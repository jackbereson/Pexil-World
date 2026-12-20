//! Deterministic grid-aligned district layouts. The selected street IDs are
//! assessed by the same city planner as a manually drawn alignment.
use crate::management::{City, Directive, Proposal};
use crate::roads::Network;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, VecDeque};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Style {
    ClassicGrid,
    Cross,
    LinearTransitSpine,
    Polycentric,
    StaggeredBrickGrid,
    Superblocks,
    ConcentricSquares,
    LadderAvenues,
    GreenFinger,
    Bagua,
    RingRadial,
    DiagonalBoulevards,
    HexagonalHoneycomb,
    Waterfront,
    Organic,
    GardenCity,
    Hybrid,
    RotatedDiamondGrid,
    TriangularMesh,
    Herringbone,
    OctagonSquareLattice,
    StarCitadel,
    RadialFan,
    SpiralBoulevard,
    RotationalPinwheel,
    TwinRings,
    TridentAvenues,
    Fishbone,
    Crescent,
    BraidedCorridors,
    CanalCity,
    Archipelago,
    HillsideTerraces,
    Canyon,
    CraterHabitat,
    SpaceportIndustrialSpine,
}
impl Style {
    pub fn grid_compatible(self) -> bool {
        matches!(
            self,
            Self::ClassicGrid
                | Self::Cross
                | Self::LinearTransitSpine
                | Self::Polycentric
                | Self::StaggeredBrickGrid
                | Self::Superblocks
                | Self::ConcentricSquares
                | Self::LadderAvenues
                | Self::GreenFinger
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize)]
pub struct Settings {
    pub style: Style,
    pub seed: u32,
    pub block_size: usize,
    pub rotation: u16,
    pub variants: usize,
    #[serde(default)]
    pub expansion: crate::urban_expansion::Mode,
    #[serde(default)]
    pub master: Option<u64>,
    #[serde(default)]
    pub anchor: Option<[i32; 2]>,
    #[serde(default)]
    pub inner: Option<[i32; 4]>,
    #[serde(default)]
    pub hybrid: Option<[Style; 2]>,
    #[serde(default)]
    pub selected_seed: Option<u32>,
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
pub struct Candidate {
    pub seed: u32,
    pub style: Style,
    pub roads: Vec<usize>,
    pub new_roads: usize,
    pub proposal: Proposal,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub geometry: Option<crate::urban_geometry::Blueprint>,
}

#[derive(Clone, Copy)]
struct Segment {
    id: usize,
    a: usize,
    b: usize,
}

#[derive(Clone, Copy)]
struct Bounds {
    width: usize,
    height: usize,
    origin: [usize; 2],
}

impl Bounds {
    fn local(self, node: usize, n: usize, rotation: u16) -> [usize; 2] {
        let x = node % n - self.origin[0];
        let y = node / n - self.origin[1];
        if rotation == 90 {
            [y, x]
        } else {
            [x, y]
        }
    }
}

pub(crate) fn variant_seed(seed: u32, index: usize) -> u32 {
    let mut z = u64::from(seed).wrapping_add((index as u64).wrapping_mul(0x9e3779b97f4a7c15));
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d049bb133111eb);
    (z ^ (z >> 31)) as u32
}

fn selected(
    settings: Settings,
    seed: u32,
    a: [usize; 2],
    b: [usize; 2],
    width: usize,
    height: usize,
) -> bool {
    let s = settings.block_size;
    let horizontal = a[1] == b[1];
    let x = a[0].min(b[0]);
    let y = a[1].min(b[1]);
    let max_x = width - 1;
    let max_y = height - 1;
    let phase = seed as usize % s;
    let shift = |maximum: usize, value: usize| {
        let middle = maximum / 2;
        if maximum >= 5 {
            (middle + value % 3).saturating_sub(1).clamp(1, maximum - 1)
        } else {
            middle
        }
    };
    let cx = shift(max_x, seed as usize);
    let cy = shift(max_y, (seed >> 8) as usize);
    let border = if horizontal {
        y == 0 || y == max_y
    } else {
        x == 0 || x == max_x
    };
    let axis = if horizontal { y == cy } else { x == cx };
    let aligned = |v: usize| (v + phase).is_multiple_of(s);
    match settings.style {
        Style::ClassicGrid => border || if horizontal { aligned(y) } else { aligned(x) },
        Style::Cross => {
            axis || border
                || if horizontal {
                    y.abs_diff(cy) == s && x.abs_diff(cx) < s * 2
                } else {
                    x.abs_diff(cx) == s && y.abs_diff(cy) < s * 2
                }
        }
        Style::LinearTransitSpine => {
            let depth = (s * 2).min(max_y);
            let y0 = cy.saturating_sub(depth);
            let y1 = (cy + depth).min(max_y);
            if horizontal {
                y == cy || y == y0 || y == y1
            } else {
                y >= y0 && y < y1 && (aligned(x) || x == 0 || x == max_x)
            }
        }
        Style::Polycentric => {
            let hubs = [max_x / 4, max_x - max_x / 4];
            let radius = s.max(1).min((max_x / 4).max(1));
            (horizontal && y == cy)
                || hubs.into_iter().any(|hub| {
                    let x0 = hub.saturating_sub(radius);
                    let x1 = (hub + radius).min(max_x);
                    let y0 = cy.saturating_sub(radius);
                    let y1 = (cy + radius).min(max_y);
                    if horizontal {
                        x >= x0 && x < x1 && (y == y0 || y == y1)
                    } else {
                        y >= y0 && y < y1 && (x == x0 || x == x1 || x == hub)
                    }
                })
        }
        Style::StaggeredBrickGrid => {
            let row_size = s.max(1);
            let brick_width = s * 2;
            border
                || if horizontal {
                    y.is_multiple_of(row_size)
                } else {
                    (x + (y / row_size % 2) * s + phase).is_multiple_of(brick_width)
                }
        }
        Style::Superblocks => {
            let block = (s * 3).max(3);
            let lx = (x + phase) % block;
            let ly = (y + phase) % block;
            border
                || if horizontal {
                    ly == 0 || (ly == block / 2 && lx < block - 1)
                } else {
                    lx == 0 || (lx == block / 2 && ly < block - 1)
                }
        }
        Style::ConcentricSquares => {
            let distance = |p: [usize; 2]| p[0].abs_diff(cx).max(p[1].abs_diff(cy));
            let da = distance(a);
            let db = distance(b);
            axis || (da == db && da > 0 && da.is_multiple_of(s))
        }
        Style::LadderAvenues => {
            let adjustment = usize::from(max_y >= 6) * (seed as usize % 2);
            let low = max_y / 4 + adjustment;
            let high = max_y - low;
            if horizontal {
                y == low || y == high
            } else {
                y >= low && y < high && (aligned(x) || x == 0 || x == max_x)
            }
        }
        Style::GreenFinger => {
            let cycle = (s * 4).max(4);
            let inside = |v: usize| (v + phase) % cycle < s * 2;
            if horizontal {
                y == max_y || (inside(x) && inside(x + 1) && (aligned(y) || y == 0))
            } else {
                inside(x) && (aligned(x) || (x + phase) % cycle == s * 2 - 1)
            }
        }
        _ => false,
    }
}

fn connected_selection(
    available: &[Segment],
    chosen: &mut BTreeSet<usize>,
    nodes: usize,
) -> Result<(), String> {
    let first = available
        .iter()
        .find(|s| chosen.contains(&s.id))
        .ok_or("The selected area has no street alignments for this style")?;
    let mut adjacency = vec![Vec::new(); nodes];
    for s in available {
        adjacency[s.a].push((s.b, s.id));
        adjacency[s.b].push((s.a, s.id));
    }
    // Join any independently generated blocks using the shortest legal grid
    // connection. Terrain-rejected segments are absent from the search graph.
    loop {
        let mut reached = vec![false; nodes];
        let mut queue = VecDeque::from([first.a]);
        reached[first.a] = true;
        while let Some(node) = queue.pop_front() {
            for &(other, edge) in &adjacency[node] {
                if chosen.contains(&edge) && !reached[other] {
                    reached[other] = true;
                    queue.push_back(other);
                }
            }
        }
        let mut target = vec![false; nodes];
        for s in available.iter().filter(|s| chosen.contains(&s.id)) {
            if !reached[s.a] {
                target[s.a] = true;
                target[s.b] = true;
            }
        }
        if !target.iter().any(|&v| v) {
            return Ok(());
        }
        let mut previous = vec![None; nodes];
        for (node, &found) in reached.iter().enumerate() {
            if found {
                previous[node] = Some((node, usize::MAX));
                queue.push_back(node);
            }
        }
        let mut destination = None;
        while let Some(node) = queue.pop_front() {
            if target[node] {
                destination = Some(node);
                break;
            }
            for &(other, edge) in &adjacency[node] {
                if previous[other].is_none() {
                    previous[other] = Some((node, edge));
                    queue.push_back(other);
                }
            }
        }
        let mut node = destination
            .ok_or("Terrain separates the layout into areas without a legal connecting street")?;
        while let Some((parent, edge)) = previous[node] {
            if edge == usize::MAX {
                break;
            }
            chosen.insert(edge);
            node = parent;
        }
    }
}

pub fn generate(
    city: &City,
    directive: Directive,
    settings: Settings,
    size: usize,
    tick: u32,
) -> Result<Vec<Candidate>, String> {
    if !settings.style.grid_compatible()
        || !matches!(settings.rotation, 0 | 90)
        || !city.urban.streets.is_empty()
        || settings.expansion.requires_geometry()
        || matches!(
            directive.family,
            crate::management::Family::Spaceport
                | crate::management::Family::Research
                | crate::management::Family::LifeSupport
        )
    {
        return crate::urban_design::generate(city, directive, settings, size, tick);
    }
    if !(1..=4).contains(&settings.block_size)
        || !matches!(settings.rotation, 0 | 90)
        || !(1..=3).contains(&settings.variants)
    {
        return Err("Invalid layout settings".into());
    }
    if directive.direct_placement() || !directive.roads.is_empty() {
        return Err("Clear the manual road draft before generating an urban layout".into());
    }
    if !city.greenfield || !city.founded {
        return Err("Choose a founded development area before generating streets".into());
    }
    if !matches!(
        directive.family,
        crate::management::Family::Residential
            | crate::management::Family::Employment
            | crate::management::Family::Industry
            | crate::management::Family::Transport
    ) || directive.road_mode != 0
    {
        return Err("Layout generation requires a two-way development or street plan".into());
    }
    directive.area.lots(size)?;
    if settings.master.is_some_and(|id| {
        !city
            .urban
            .future
            .iter()
            .any(|p| p.id == id && p.area.id == directive.area.id)
    }) {
        return Err("Select the saved future planning area".into());
    }
    let n = size / 2;
    let network = Network::new(size);
    let mut available = Vec::new();
    let mut id = 0;
    for a in 0..n * n {
        for b in [
            (a % n + 1 < n).then_some(a + 1),
            (a + n < n * n).then_some(a + n),
        ]
        .into_iter()
        .flatten()
        {
            let link = &network.links[4 + 2 * id];
            let from = network.nodes[link.from].pos;
            let to = network.nodes[link.to].pos;
            if directive
                .area
                .contains(f64::from(from.0 + to.0) / 2., f64::from(from.1 + to.1) / 2.)
                && city.terrain.as_ref().is_none_or(|terrain| {
                    terrain.roads[id].allowed && !terrain.closed.contains(&id)
                })
            {
                available.push(Segment { id, a, b });
            }
            id += 1;
        }
    }
    if available.is_empty() {
        return Err("Select a larger area with eligible streets".into());
    }
    let mut min = [n, n];
    let mut max = [0, 0];
    for node in available.iter().flat_map(|s| [s.a, s.b]) {
        let p = [node % n, node / n];
        for axis in 0..2 {
            min[axis] = min[axis].min(p[axis]);
            max[axis] = max[axis].max(p[axis]);
        }
    }
    let bounds = Bounds {
        origin: min,
        width: max[0] - min[0] + 1,
        height: max[1] - min[1] + 1,
    };
    if settings.style != Style::ClassicGrid && (bounds.width < 3 || bounds.height < 3) {
        return Err(
            "This style requires room for at least three junctions in both directions".into(),
        );
    }
    let [width, height] = if settings.rotation == 90 {
        [bounds.height, bounds.width]
    } else {
        [bounds.width, bounds.height]
    };
    let mut candidates = Vec::new();
    let mut signatures = BTreeSet::new();
    let mut failure = None;
    for index in 0..settings.variants * 3 {
        let seed = if index == 0 {
            settings
                .selected_seed
                .unwrap_or_else(|| variant_seed(settings.seed, index))
        } else {
            variant_seed(settings.seed, index)
        };
        let mut chosen: BTreeSet<usize> = available
            .iter()
            .filter(|edge| {
                selected(
                    settings,
                    seed,
                    bounds.local(edge.a, n, settings.rotation),
                    bounds.local(edge.b, n, settings.rotation),
                    width,
                    height,
                )
            })
            .map(|edge| edge.id)
            .collect();
        if let Err(error) = connected_selection(&available, &mut chosen, n * n) {
            failure = Some(error);
            continue;
        }
        let roads: Vec<_> = chosen.into_iter().collect();
        if !signatures.insert(roads.clone()) {
            continue;
        }
        let mut request = directive.clone();
        request.roads = roads.clone();
        // Transport work must commission the complete selection in this phase.
        if request.family == crate::management::Family::Transport {
            request.target = crate::plan::segments(size).max(1) as u32;
        }
        // Reserve the finger corridors from automatic infill; explicit zoning
        // remains a hard constraint in the existing development assessor.
        if settings.style == Style::GreenFinger
            && request.family != crate::management::Family::Transport
        {
            let eligible: BTreeSet<_> = available
                .iter()
                .filter(|s| roads.binary_search(&s.id).is_ok())
                .flat_map(|s| [s.a, s.b])
                .collect();
            let original = &request.zone;
            request.zone = request
                .area
                .lots(size)?
                .into_iter()
                .filter(|&lot| {
                    eligible.contains(&((lot / size / 2) * n + lot % size / 2))
                        && (original.is_empty() || original.contains(&lot))
                })
                .collect();
            if request.zone.is_empty() {
                failure =
                    Some("No eligible development plots in the selected green fingers".into());
                continue;
            }
        }
        let proposal = city.assess_for(request, size, tick, settings.master)?;
        let new_roads = proposal
            .projects
            .iter()
            .filter(|p| {
                matches!(
                    p.work,
                    crate::management::Work::Access | crate::management::Work::Transport
                )
            })
            .flat_map(|p| &p.roads)
            .collect::<BTreeSet<_>>()
            .len();
        candidates.push(Candidate {
            seed,
            style: settings.style,
            roads,
            new_roads,
            proposal,
            geometry: None,
        });
        if candidates.len() == settings.variants {
            break;
        }
    }
    if candidates.is_empty() {
        return Err(failure.unwrap_or_else(|| "No layout fits the selected area".into()));
    }
    // Feasible proposals precede blocked alternatives, with deterministic cost ordering.
    candidates.sort_by_key(|c| (!c.proposal.blockers.is_empty(), c.proposal.cost, c.seed));
    Ok(candidates)
}
