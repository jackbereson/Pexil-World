//! Characteristic street skeletons, expressed in local planning coordinates.
//! The common urban_design pipeline assembles their actual intersections and
//! fits each road and development parcel to the surveyed world.
use crate::urban_design::Sketch;
use crate::urban_geometry::RoadClass::{Arterial, Collector, Local};
use crate::urban_layout::{Settings, Style};
use std::f64::consts::{PI, TAU};

type P = [f64; 2];
fn polar(center: P, radius: f64, angle: f64) -> P {
    [
        center[0] + radius * angle.cos(),
        center[1] + radius * angle.sin(),
    ]
}
fn rotate([x, z]: P, angle: f64) -> P {
    let (s, c) = angle.sin_cos();
    [x * c - z * s, x * s + z * c]
}
fn lerp(a: P, b: P, t: f64) -> P {
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}
fn closed(center: P, radius: f64, sides: usize, angle: f64) -> Vec<P> {
    (0..=sides)
        .map(|i| polar(center, radius, angle + TAU * i as f64 / sides as f64))
        .collect()
}
fn radial(s: &mut Sketch, sides: usize, radii: &[f64], spokes: usize, twist: f64) {
    for (i, &r) in radii.iter().enumerate() {
        s.path(
            &closed([0., 0.], r, sides, twist),
            if i + 1 == radii.len() {
                Arterial
            } else {
                Collector
            },
        );
    }
    if radii.len() > 1 {
        for i in 0..spokes {
            let a = twist + TAU * i as f64 / spokes as f64;
            s.line(
                polar([0., 0.], radii[0], a),
                polar([0., 0.], *radii.last().unwrap(), a),
                Arterial,
            );
        }
    }
    s.reserve(&closed([0., 0.], radii[0] * 0.74, sides, twist));
}
fn arc(
    s: &mut Sketch,
    center: P,
    r: f64,
    start: f64,
    end: f64,
    steps: usize,
    class: crate::urban_geometry::RoadClass,
) {
    s.path(
        &(0..=steps)
            .map(|i| polar(center, r, start + (end - start) * i as f64 / steps as f64))
            .collect::<Vec<_>>(),
        class,
    );
}
pub fn sketch(s: &mut Sketch, settings: Settings, seed: u32) -> Result<(), String> {
    let span = s.size();
    let columns = ((span[0] / (110. * settings.block_size as f64)).round() as usize).clamp(1, 12);
    let rows = ((span[1] / (110. * settings.block_size as f64)).round() as usize).clamp(1, 12);
    let jitter = (seed % 7) as f64 * 0.012 - 0.036;
    match settings.style {
        Style::ClassicGrid => s.grid([-1., -1., 1., 1.], columns, rows, Local),
        Style::Cross => {
            s.grid(
                [-0.85, -0.85, 0.85, 0.85],
                columns.clamp(1, 3),
                rows.clamp(1, 3),
                Local,
            );
            s.line([-1., 0.], [1., 0.], Arterial);
            s.line([0., -1.], [0., 1.], Arterial);
        }
        Style::Bagua => {
            let inner = 0.28 + jitter;
            let outer = 0.95;
            if span[0].min(span[1]) >= 550. && settings.block_size <= 2 {
                radial(s, 8, &[inner, 0.61 + jitter, outer], 8, PI / 8.);
            } else {
                radial(s, 8, &[inner, outer], 8, PI / 8.);
            }
        }
        Style::DiagonalBoulevards => {
            s.grid([-1., -1., 1., 1.], columns, rows, Local);
            s.line([-1., -1.], [1., 1.], Arterial);
            if seed.is_multiple_of(2) {
                s.line([-1., 1.], [1., -1.], Arterial);
            }
        }
        Style::RotatedDiamondGrid => {
            s.rotate(PI / 4.);
            s.grid(
                [-1.35 - jitter, -1.35 - jitter, 1.35 + jitter, 1.35 + jitter],
                columns.max(2) + 1,
                rows.max(2) + 1,
                Collector,
            );
        }
        Style::HexagonalHoneycomb => {
            let radius = (2. / columns.max(3) as f64).clamp(0.23, 0.64) * (1. + jitter);
            let n = (2.0 / radius).ceil() as i32;
            for q in -n..=n {
                for r in -n..=n {
                    let center = [
                        1.5 * radius * f64::from(q),
                        3f64.sqrt() * radius * (f64::from(r) + f64::from(q) / 2.),
                    ];
                    if center[0].abs() > 1. + radius || center[1].abs() > 1. + radius {
                        continue;
                    }
                    s.path(
                        &closed(center, radius, 6, 0.),
                        if q % 3 == 0 { Collector } else { Local },
                    );
                }
            }
        }
        Style::TriangularMesh => {
            let pitch = (2. / columns.max(3) as f64).clamp(0.24, 0.7) * (1. + jitter);
            let dy = pitch * 3f64.sqrt() / 2.;
            let n = (2. / pitch).ceil() as i32;
            for row in -n..=n {
                for col in -n..=n {
                    let shift = if row.rem_euclid(2) == 0 {
                        0.
                    } else {
                        pitch / 2.
                    };
                    let a = [f64::from(col) * pitch + shift, f64::from(row) * dy];
                    if a[0].abs() > 1. + pitch || a[1].abs() > 1. + pitch {
                        continue;
                    }
                    s.line(a, [a[0] + pitch, a[1]], Collector);
                    s.line(a, [a[0] - pitch / 2., a[1] + dy], Local);
                    s.line(a, [a[0] + pitch / 2., a[1] + dy], Local);
                }
            }
        }
        Style::OctagonSquareLattice => {
            let n = columns.clamp(2, 6);
            let p = 2. / n as f64;
            let cut = p / (2. + 2f64.sqrt());
            for x in 0..n {
                for y in 0..n {
                    let a = -1. + p * x as f64 + jitter;
                    let b = -1. + p * y as f64 + jitter / 2.;
                    let c = a + p;
                    let d = b + p;
                    s.path(
                        &[
                            [a + cut, b],
                            [c - cut, b],
                            [c, b + cut],
                            [c, d - cut],
                            [c - cut, d],
                            [a + cut, d],
                            [a, d - cut],
                            [a, b + cut],
                            [a + cut, b],
                        ],
                        Local,
                    );
                }
            }
        }
        Style::Herringbone => {
            let n = columns.max(3);
            s.line([-1., 0.], [1., 0.], Arterial);
            s.line([-1., -0.9], [1., -0.9], Collector);
            s.line([-1., 0.9], [1., 0.9], Collector);
            for i in 0..=n {
                let x = -1. + 2. * i as f64 / n as f64;
                let d = if i % 2 == 0 {
                    0.33 + jitter
                } else {
                    -0.33 - jitter
                };
                s.line([x, 0.], [(x + d).clamp(-1., 1.), -0.9], Local);
                s.line([x, 0.], [(x - d).clamp(-1., 1.), 0.9], Local);
            }
        }
        Style::StarCitadel => {
            let points = 5 + (seed % 3) as usize;
            let mut star = Vec::new();
            for i in 0..=points * 2 {
                let a = TAU * i as f64 / (points * 2) as f64 - PI / 2.;
                let r = if i % 2 == 0 { 0.96 } else { 0.62 + jitter };
                star.push(polar([0., 0.], r, a));
            }
            s.path(&star, Arterial);
            let inner = closed([0., 0.], 0.35, points * 2, -PI / 2.);
            s.path(&inner, Collector);
            for i in 0..points * 2 {
                s.line(inner[i], star[i], Local);
            }
            s.reserve(&closed([0., 0.], 0.24, points * 2, -PI / 2.));
        }
        Style::RotationalPinwheel => {
            let arm = [[0.22, -0.2], [0.22, -0.91], [0.91, -0.91], [0.91, -0.39]];
            let local = [[0.22, -0.52], [0.63, -0.52], [0.63, -0.91]];
            let turn = if seed.is_multiple_of(2) { 1. } else { -1. };
            s.path(
                &[
                    [0.22, -0.22],
                    [0.22, 0.22],
                    [-0.22, 0.22],
                    [-0.22, -0.22],
                    [0.22, -0.22],
                ],
                Arterial,
            );
            for i in 0..4 {
                let a = PI / 2. * i as f64;
                let transform = |[x, z]: P| rotate([x * turn, z], a);
                s.path(&arm.map(transform), Arterial);
                s.path(&local.map(transform), Collector);
            }
            s.reserve(&[[-0.15, -0.15], [0.15, -0.15], [0.15, 0.15], [-0.15, 0.15]]);
        }
        Style::TridentAvenues => {
            let root = [0., 0.91 - jitter];
            let ends = [[-0.97 + jitter, -0.91], [0., -0.91], [0.97 - jitter, -0.91]];
            for end in ends {
                s.line(root, end, Arterial);
            }
            let n = rows.max(3);
            for i in 1..=n {
                let t = i as f64 / n as f64;
                s.path(&ends.map(|p| lerp(root, p, t)), Collector);
            }
        }
        Style::Fishbone => {
            s.line([-1., 0.], [1., 0.], Arterial);
            s.line([-1., -0.92], [1., -0.92], Collector);
            s.line([-1., 0.92], [1., 0.92], Collector);
            for i in 0..=columns.max(4) {
                let n = columns.max(4);
                let x = -1. + 2. * i as f64 / n as f64;
                let end = (x + 0.31 + jitter).clamp(-1., 1.);
                s.line([x, 0.], [end, -0.92], Local);
                s.line([x, 0.], [end, 0.92], Local);
            }
        }
        Style::RingRadial => {
            let count = if seed.is_multiple_of(2) { 8 } else { 12 };
            let sides = count * 4;
            let radii = if span[0].min(span[1]) >= 600. && settings.block_size <= 2 {
                vec![0.23, 0.57 + jitter, 0.94]
            } else {
                vec![0.32, 0.94]
            };
            radial(s, sides, &radii, count, 0.);
        }
        Style::GardenCity => {
            let n = 4;
            let r = 0.33 + jitter;
            s.path(&closed([0., 0.], 0.25, 24, 0.), Arterial);
            s.reserve(&closed([0., 0.], 0.19, 24, 0.));
            for i in 0..n {
                let angle = i as f64 * TAU / n as f64;
                let center = polar([0., 0.], 0.61, angle);
                s.path(&closed(center, r, 20, angle), Collector);
                s.line(
                    polar([0., 0.], 0.25, angle),
                    polar(center, r, angle + PI),
                    Collector,
                );
                s.line(center, polar(center, r, angle), Local);
                s.line(center, polar(center, r, angle + PI), Local);
            }
        }
        Style::RadialFan => {
            let center = [0., 0.87];
            let angle = PI / 2.;
            let open = PI * (0.62 + jitter);
            let n = 6;
            for i in 0..=n {
                let a = angle + PI - open / 2. + open * i as f64 / n as f64;
                s.line(center, polar(center, 1.65, a), Arterial);
            }
            for r in [0.55, 1.1, 1.65] {
                arc(
                    s,
                    center,
                    r,
                    angle + PI - open / 2.,
                    angle + PI + open / 2.,
                    n * 4,
                    Collector,
                );
            }
        }
        Style::SpiralBoulevard => {
            let steps = 48;
            let turns = 1.5 + jitter;
            let p: Vec<_> = (0..=steps)
                .map(|i| {
                    let t = i as f64 / steps as f64;
                    polar([0., 0.], 0.18 + 0.77 * t, turns * TAU * t)
                })
                .collect();
            s.path(&p, Arterial);
            for i in [8, 20, 32] {
                s.line(p[i], p[(i + 24).min(steps)], Collector);
            }
            s.reserve(&closed([0., 0.], 0.13, 24, 0.));
        }
        Style::TwinRings => {
            let r = 0.44 + jitter;
            for center in [[-0.53, 0.], [0.53, 0.]] {
                s.path(&closed(center, r, 24, 0.), Arterial);
                s.path(&closed(center, r * 0.48, 16, 0.), Collector);
                for i in 0..8 {
                    let a = TAU * i as f64 / 8.;
                    s.line(polar(center, r * 0.48, a), polar(center, r, a), Local);
                }
                s.reserve(&closed(center, r * 0.32, 16, 0.));
            }
            s.line([-0.53 + r, 0.], [0.53 - r, 0.], Arterial);
        }
        Style::Crescent => {
            let center = [0., -0.72];
            let start = 0.15;
            let end = PI - 0.15;
            for (i, r) in [0.82, 1.18 + jitter, 1.62].into_iter().enumerate() {
                arc(
                    s,
                    center,
                    r,
                    start,
                    end,
                    30,
                    if i == 2 { Arterial } else { Collector },
                );
            }
            for i in 0..=7 {
                let angle = start + (end - start) * i as f64 / 7.;
                s.line(
                    polar(center, 0.82, angle),
                    polar(center, 1.62, angle),
                    Local,
                );
            }
        }
        Style::BraidedCorridors => {
            let steps = 32;
            let amp = 0.56 + jitter;
            let a: Vec<_> = (0..=steps)
                .map(|i| {
                    let t = i as f64 / steps as f64;
                    [-1. + 2. * t, amp * (TAU * t).sin()]
                })
                .collect();
            let b: Vec<_> = a.iter().map(|[x, z]| [*x, -z]).collect();
            s.path(&a, Arterial);
            s.path(&b, Arterial);
            for i in (2..steps).step_by(5) {
                s.line(a[i], b[i], Collector);
            }
        }
        Style::LinearTransitSpine | Style::LadderAvenues => {
            let depth = if settings.style == Style::LinearTransitSpine {
                0.4
            } else {
                0.7
            };
            s.line([-1., -depth], [1., -depth], Arterial);
            s.line([-1., depth], [1., depth], Arterial);
            if settings.style == Style::LinearTransitSpine {
                s.line([-1., 0.], [1., 0.], Arterial);
            }
            for i in 0..=columns.max(3) {
                let x = -1. + 2. * i as f64 / columns.max(3) as f64;
                s.line([x, -depth], [x, depth], Local);
            }
        }
        Style::Polycentric => {
            for center in [-0.53, 0.53] {
                s.grid(
                    [center - 0.43, -0.8, center + 0.43, 0.8],
                    2,
                    rows.max(2),
                    Collector,
                );
            }
            s.line([-1., 0.], [1., 0.], Arterial);
        }
        Style::StaggeredBrickGrid => {
            let n = rows.max(3);
            let m = columns.max(3);
            for y in 0..=n {
                let z = -1. + 2. * y as f64 / n as f64;
                s.line([-1., z], [1., z], Collector);
                if y == n {
                    break;
                }
                for col in 0..=m {
                    let x =
                        (-1. + 2. * col as f64 / m as f64 + f64::from((y % 2) as u32) / m as f64)
                            .clamp(-1., 1.);
                    s.line([x, z], [x, z + 2. / n as f64], Local);
                }
            }
        }
        Style::Superblocks => {
            s.grid(
                [-1., -1., 1., 1.],
                columns.clamp(2, 4),
                rows.clamp(2, 4),
                Arterial,
            );
            s.line([-1., 0.], [1., 0.], Collector);
            s.line([0., -1.], [0., 1.], Collector);
        }
        Style::ConcentricSquares => {
            for r in [0.35, 0.65, 0.95] {
                s.path(&[[-r, -r], [r, -r], [r, r], [-r, r], [-r, -r]], Collector);
            }
            s.line([-0.95, 0.], [0.95, 0.], Arterial);
            s.line([0., -0.95], [0., 0.95], Arterial);
            s.reserve(&[[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]]);
        }
        Style::GreenFinger => {
            let n = columns.max(3);
            s.line([-1., 0.93], [1., 0.93], Arterial);
            for i in 0..n {
                let x = -1. + 2. * i as f64 / n as f64;
                let w = 1.25 / n as f64;
                s.grid([x, -0.92, x + w, 0.93], 1, rows.max(2), Local);
                s.reserve(&[
                    [x + w + 0.03, -0.92],
                    [x + 2. / n as f64 - 0.03, -0.92],
                    [x + 2. / n as f64 - 0.03, 0.8],
                    [x + w + 0.03, 0.8],
                ]);
            }
        }
        _ => {
            return Err("This pattern requires its surveyed terrain or mixed-style planner".into())
        }
    }
    Ok(())
}

pub fn outer_ring(s: &mut Sketch, settings: Settings) {
    match settings.style {
        Style::Bagua => s.path(&closed([0., 0.], 0.95, 8, PI / 8.), Arterial),
        Style::ConcentricSquares => s.path(
            &[
                [-0.94, -0.94],
                [0.94, -0.94],
                [0.94, 0.94],
                [-0.94, 0.94],
                [-0.94, -0.94],
            ],
            Arterial,
        ),
        _ => s.path(&closed([0., 0.], 0.95, 40, 0.), Arterial),
    }
}
