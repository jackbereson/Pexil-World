//! Seeded land survey and flood damage for the organic planning scenario.
use crate::{management::Area, roads::Network};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SurveyKind {
    #[default]
    River,
    Canals,
    Archipelago,
    Hillside,
    Canyon,
    Crater,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Cell {
    pub elevation: u8,
    pub water: bool,
    pub protected: bool,
    pub floodplain: bool,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct RoadProfile {
    pub points: [[f32; 2]; 3],
    pub bridge: bool,
    pub clearance: f32,
    pub floodplain: bool,
    pub allowed: bool,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Corridor {
    pub endpoints: [usize; 2],
    pub profile: RoadProfile,
    pub reserved: Vec<usize>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Terrain {
    pub seed: u32,
    pub cells: Vec<Cell>,
    pub roads: Vec<RoadProfile>,
    pub waterway: Vec<[f32; 2]>,
    pub corridors: Vec<Corridor>,
    pub flooded: BTreeSet<usize>,
    pub closed: BTreeSet<usize>,
    pub damaged_power: BTreeSet<usize>,
    pub damaged_water: BTreeSet<usize>,
    pub event: u32,
    pub water_level: u8,
}
impl Terrain {
    /// Additional surveyed worlds share the existing terrain, road, flood and
    /// bridge state schema. Bridges are available only at surveyed alignments.
    pub fn survey(size: usize, seed: u32, kind: SurveyKind) -> Self {
        if kind == SurveyKind::River {
            return Self::generate(size, seed);
        }
        let low = (1 - size as i32 / 2) * 50;
        let span = (size * 50) as f32;
        let center = low as f32 + span / 2.;
        let phase = (seed % 79) as f32 / 79.;
        let sample = |x: f32, z: f32| {
            let dx = x - center;
            let dz = z - center;
            let nx = dx / span;
            let nz = dz / span;
            let canyon = dx - 44. - 18. * (nz * 8. + phase).sin();
            let channel_pitch = (span * 0.18 / 100.).round() * 100.;
            let canal = ((dx - 44.).abs() - channel_pitch).abs();
            let center_channel = (dz - 44.).abs();
            let radial = nx.hypot(nz);
            let water = match kind {
                SurveyKind::Canals => canal < 25. || center_channel < 24.,
                SurveyKind::Archipelago => {
                    (dx - 44.).abs() < 26. || center_channel < 26. || (nx.abs() + nz.abs()) > 0.85
                }
                SurveyKind::Canyon => canyon.abs() < 28.,
                _ => false,
            };
            let h = if water {
                0
            } else {
                match kind {
                    SurveyKind::Hillside => (2. + (nx + 0.5) * 7. + (nz * 4. + phase).sin())
                        .round()
                        .clamp(1., 9.) as u8,
                    SurveyKind::Crater => {
                        if radial > 0.39 && radial < 0.45 {
                            11
                        } else {
                            (2. + radial * 9.).min(8.).round() as u8
                        }
                    }
                    SurveyKind::Canyon => (4. + (canyon.abs() / 80.).min(4.)).round() as u8,
                    _ => {
                        if nx.abs() > 0.4 {
                            5
                        } else {
                            3
                        }
                    }
                }
            };
            let floodplain = !water
                && match kind {
                    SurveyKind::Canals => canal < 70. || center_channel < 70.,
                    SurveyKind::Archipelago => (dx - 44.).abs() < 70. || center_channel < 70.,
                    SurveyKind::Canyon => canyon.abs() < 70.,
                    _ => false,
                };
            Cell {
                elevation: h,
                water,
                protected: water || h >= 10,
                floodplain,
            }
        };
        let cells = (0..size * size)
            .map(|i| {
                sample(
                    low as f32 + (i % size) as f32 * 50. + 25.,
                    low as f32 + (i / size) as f32 * 50. + 25.,
                )
            })
            .collect::<Vec<_>>();
        let net = Network::new(size);
        let roads = (0..crate::plan::segments(size))
            .map(|id| {
                let link = &net.links[4 + 2 * id];
                let a = net.nodes[link.from].pos;
                let b = net.nodes[link.to].pos;
                let a = [a.0 as f32, a.1 as f32];
                let b = [b.0 as f32, b.1 as f32];
                let mid = [(a[0] + b[0]) / 2., (a[1] + b[1]) / 2.];
                let samples = (0..=12)
                    .map(|i| {
                        let t = i as f32 / 12.;
                        sample(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
                    })
                    .collect::<Vec<_>>();
                let wet = samples.iter().any(|c| c.water);
                let bridge = wet && !samples[0].protected && !samples[12].protected;
                let allowed = bridge || (!wet && samples.iter().all(|c| !c.protected));
                RoadProfile {
                    points: [a, mid, b],
                    bridge,
                    clearance: if bridge { 12. } else { 0. },
                    floodplain: samples.iter().any(|c| c.floodplain),
                    allowed,
                }
            })
            .collect();
        Self {
            seed,
            cells,
            roads,
            waterway: vec![],
            corridors: vec![],
            flooded: BTreeSet::new(),
            closed: BTreeSet::new(),
            damaged_power: BTreeSet::new(),
            damaged_water: BTreeSet::new(),
            event: 0,
            water_level: 0,
        }
    }
    pub fn generate(size: usize, seed: u32) -> Self {
        let n = size / 2;
        let low = (1. - size as f32 / 2.) * 50.;
        let span = size as f32 * 50.;
        let phase = (seed % 1009) as f32 * 0.00623;
        let river = |z: f32| {
            let t = (z - low) / span;
            low + span * (0.64 + 0.055 * (t * 7. + phase).sin())
        };
        let width = 24.;
        let distance = |x: f32, z: f32| (x - river(z)).abs();
        let elevation = |x: f32, z: f32| {
            let height =
                4. + 3. * ((x - low) / span * 7. + phase).sin() * ((z - low) / span * 5.).cos();
            (height + (distance(x, z) / 65.).min(4.)).round() as u8
        };
        let cells: Vec<Cell> = (0..size * size)
            .map(|id| {
                let x = low + (id % size) as f32 * 50. + 25.;
                let z = low + (id / size) as f32 * 50. + 25.;
                let d = distance(x, z);
                let water = d < width + 12.;
                let h = if water { 0 } else { elevation(x, z) };
                Cell {
                    elevation: h,
                    water,
                    protected: water || h >= 10,
                    floodplain: !water && d < width + 63.,
                }
            })
            .collect();
        let network = Network::new(size);
        let mut roads: Vec<_> = (0..crate::plan::segments(size))
            .map(|id| {
                let link = &network.links[4 + id * 2];
                let a = network.nodes[link.from].pos;
                let b = network.nodes[link.to].pos;
                let a = [a.0 as f32, a.1 as f32];
                let b = [b.0 as f32, b.1 as f32];
                let mid = [(a[0] + b[0]) / 2., (a[1] + b[1]) / 2.];
                let crossing = (0..=12).any(|i| {
                    let t = i as f32 / 12.;
                    distance(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) < width
                });
                let bend = 5. * (phase + id as f32 * 0.37).sin();
                RoadProfile {
                    points: [
                        a,
                        if link.vertical {
                            [mid[0] + bend, mid[1]]
                        } else {
                            [mid[0], mid[1] + bend]
                        },
                        b,
                    ],
                    bridge: false,
                    clearance: 0.,
                    floodplain: distance(mid[0], mid[1]) < width + 63.,
                    allowed: !crossing,
                }
            })
            .collect();
        // Bridge sites at three separated east/west crossings. A bridge spans
        // the river channel between existing dry junctions.
        let mut selected = BTreeSet::new();
        for target in [n / 6, n / 2, n * 5 / 6] {
            if let Some((id, _)) = roads
                .iter()
                .enumerate()
                .filter(|(id, road)| {
                    let link = &network.links[4 + id * 2];
                    !selected.contains(id)
                        && !link.vertical
                        && !road.allowed
                        && (road.points[0][0] - river(road.points[0][1]))
                            * (road.points[2][0] - river(road.points[2][1]))
                            < 0.
                })
                .min_by_key(|(id, _)| {
                    let link = &network.links[4 + id * 2];
                    let road = &roads[*id];
                    let dry = distance(road.points[0][0], road.points[0][1])
                        .min(distance(road.points[2][0], road.points[2][1]));
                    (dry < width + 8., (link.from / n).abs_diff(target))
                })
            {
                selected.insert(id);
            }
        }
        for id in selected {
            roads[id].allowed = true;
            roads[id].bridge = true;
            roads[id].clearance = 12.;
        }
        let mut terrain = Self {
            seed,
            cells,
            roads,
            waterway: (0..=size * 4)
                .map(|i| {
                    let z = low + span * i as f32 / (size * 4) as f32;
                    [river(z), z]
                })
                .collect(),
            corridors: vec![],
            flooded: BTreeSet::new(),
            closed: BTreeSet::new(),
            damaged_power: BTreeSet::new(),
            damaged_water: BTreeSet::new(),
            event: 0,
            water_level: 0,
        };
        let mut access = Network::new(size);
        terrain.filter(&mut access, size, None);
        let reachable = access.round_trip_reachable(0);
        for (id, cell) in terrain.cells.iter_mut().enumerate() {
            let node = (id / size / 2) * (size / 2) + id % size / 2;
            if !reachable[node] {
                cell.protected = true;
            }
        }
        terrain
    }
    pub fn buildable(&self, id: usize) -> bool {
        !self.cells[id].protected && !self.flooded.contains(&id)
    }
    pub fn filter(
        &self,
        network: &mut Network,
        size: usize,
        commissioned: Option<&BTreeSet<usize>>,
    ) {
        self.filter_grid(network, size, commissioned);
        for corridor in &self.corridors {
            network.add_corridor(corridor.endpoints, corridor.profile.points);
        }
    }

    pub(crate) fn filter_grid(
        &self,
        network: &mut Network,
        size: usize,
        commissioned: Option<&BTreeSet<usize>>,
    ) {
        let active: BTreeSet<_> = self
            .roads
            .iter()
            .enumerate()
            .filter_map(|(id, route)| {
                (route.allowed
                    && !self.closed.contains(&id)
                    && commissioned.is_none_or(|roads| roads.contains(&id)))
                .then_some(id)
            })
            .collect();
        network.restrict(&active, size);
        for (i, road) in self.roads.iter().enumerate() {
            for side in 0..2 {
                let link = &mut network.links[4 + i * 2 + side];
                let mut points = road.points;
                if (side == 1) != link.reversed {
                    points.reverse();
                }
                link.profile = Some(crate::roads::Profile {
                    points,
                    clearance: road.clearance,
                });
            }
        }
    }
    pub fn diagonal_candidates(
        &self,
        network: &Network,
        size: usize,
        area: &Area,
    ) -> Vec<Corridor> {
        let n = size / 2;
        let low = (1. - size as f32 / 2.) * 50.;
        let mut result = vec![];
        for row in 0..n - 1 {
            for col in 0..n - 1 {
                let corner = row * n + col;
                for [a, b] in [[corner, corner + n + 1], [corner + 1, corner + n]] {
                    let from = &network.nodes[a];
                    let to = &network.nodes[b];
                    if from.circle
                        || to.circle
                        || from.outgoing.is_empty()
                        || to.outgoing.is_empty()
                        || from.incoming.is_empty()
                        || to.incoming.is_empty()
                    {
                        continue;
                    }
                    let a_pos = [from.pos.0 as f32, from.pos.1 as f32];
                    let b_pos = [to.pos.0 as f32, to.pos.1 as f32];
                    let c = [
                        (a_pos[0] + b_pos[0]) * 0.5 + 4.,
                        (a_pos[1] + b_pos[1]) * 0.5 - 4.,
                    ];
                    let mut reserved = BTreeSet::new();
                    let mut valid = true;
                    for j in 1..20 {
                        let t = j as f32 / 20.;
                        let v = 1. - t;
                        let x = v * v * a_pos[0] + 2. * v * t * c[0] + t * t * b_pos[0];
                        let z = v * v * a_pos[1] + 2. * v * t * c[1] + t * t * b_pos[1];
                        if !area.contains(x as f64, z as f64) {
                            valid = false;
                            break;
                        }
                        for dx in [-7., 0., 7.] {
                            for dz in [-7., 0., 7.] {
                                let col = ((x + dx - low) / 50.).floor() as usize;
                                let row = ((z + dz - low) / 50.).floor() as usize;
                                if col >= size || row >= size {
                                    valid = false;
                                    continue;
                                }
                                let id = row * size + col;
                                if !self.buildable(id) || self.cells[id].floodplain {
                                    valid = false;
                                }
                                reserved.insert(id);
                            }
                        }
                    }
                    if valid && !reserved.is_empty() {
                        result.push(Corridor {
                            endpoints: [a, b],
                            profile: RoadProfile {
                                points: [a_pos, c, b_pos],
                                bridge: false,
                                clearance: 0.,
                                floodplain: false,
                                allowed: true,
                            },
                            reserved: reserved.into_iter().collect(),
                        });
                    }
                }
            }
        }
        result
    }
    pub fn districts(size: usize) -> Vec<Area> {
        let low = (1. - size as f64 / 2.) * 50.;
        let span = size as f64 * 50.;
        [
            ("core", "Central Core", [0.30, 0.29, 0.58, 0.64]),
            ("old-town", "Old Town", [0.0, 0.0, 0.30, 0.54]),
            ("prism", "Prism District", [0.71, 0.0, 1.0, 0.42]),
            ("south-bank", "South Bank", [0.0, 0.64, 0.57, 1.0]),
            ("harbor", "Harbor", [0.70, 0.72, 1.0, 1.0]),
            ("riverfront", "Riverfront", [0.53, 0.0, 0.73, 1.0]),
            ("industrial", "Industrial Zone", [0.73, 0.42, 1.0, 0.72]),
        ]
        .into_iter()
        .map(|(id, name, [x1, z1, x2, z2])| Area {
            id: id.into(),
            name: name.into(),
            polygon: [[x1, z1], [x2, z1], [x2, z2], [x1, z2]]
                .map(|p| p.map(|v| low + v * span))
                .to_vec(),
        })
        .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn organic_survey_seed_sweep() {
        let mut maps = BTreeSet::new();
        for seed in 0..200 {
            let terrain = Terrain::generate(32, seed);
            let bytes = serde_json::to_string(&terrain).unwrap();
            assert_eq!(
                bytes,
                serde_json::to_string(&Terrain::generate(32, seed)).unwrap()
            );
            maps.insert(bytes);
            assert_eq!(terrain.roads.iter().filter(|r| r.bridge).count(), 3);
            assert!(terrain.cells.iter().any(|c| c.water));
            assert!(terrain.cells.iter().filter(|c| !c.protected).count() > 500);
            let mut network = Network::new(32);
            terrain.filter(&mut network, 32, None);
            let connected = network.round_trip_reachable(0);
            assert!(terrain
                .cells
                .iter()
                .enumerate()
                .all(|(id, cell)| cell.protected || connected[(id / 32 / 2) * 16 + id % 32 / 2]));
            assert!(
                connected[..256].iter().filter(|&&v| v).count() > 215,
                "seed {seed}"
            );
        }
        assert_eq!(maps.len(), 200);
    }
}
