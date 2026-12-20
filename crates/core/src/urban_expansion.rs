//! Citywide expansion survey and editable future master-plan reservations.
use crate::management::{Area, City, Directive, Family, Status, Work};
use crate::urban_geometry::{District, Street};
use crate::urban_layout::{Candidate, Settings, Style};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    #[default]
    District,
    Directional,
    Continuation,
    Ring,
    Corridor,
    Satellite,
    Infill,
    Redevelopment,
    Demolition,
}
impl Mode {
    pub fn requires_geometry(self) -> bool {
        matches!(
            self,
            Self::Ring | Self::Infill | Self::Redevelopment | Self::Demolition
        )
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Direction {
    North,
    NorthEast,
    East,
    SouthEast,
    South,
    SouthWest,
    West,
    NorthWest,
}
impl Direction {
    fn vector(self) -> [i32; 2] {
        match self {
            Self::North => [0, -1],
            Self::NorthEast => [1, -1],
            Self::East => [1, 0],
            Self::SouthEast => [1, 1],
            Self::South => [0, 1],
            Self::SouthWest => [-1, 1],
            Self::West => [-1, 0],
            Self::NorthWest => [-1, -1],
        }
    }
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct MasterEntry {
    pub id: u64,
    pub area: Area,
    pub settings: Settings,
    pub family: Family,
    pub roads: Vec<usize>,
    pub streets: Vec<Street>,
    pub reserved: Vec<usize>,
}
#[derive(Debug, Serialize)]
pub struct Suggestion {
    pub area: Area,
    pub settings: Settings,
}
fn bounds(area: &Area) -> [i32; 4] {
    let mut b = [i32::MAX, i32::MAX, i32::MIN, i32::MIN];
    for p in &area.polygon {
        let x = p[0].round() as i32;
        let z = p[1].round() as i32;
        b[0] = b[0].min(x);
        b[1] = b[1].min(z);
        b[2] = b[2].max(x);
        b[3] = b[3].max(z);
    }
    b
}
fn rect(id: String, name: String, b: [i32; 4]) -> Area {
    Area {
        id,
        name,
        polygon: vec![
            [b[0] as f64, b[1] as f64],
            [b[2] as f64, b[1] as f64],
            [b[2] as f64, b[3] as f64],
            [b[0] as f64, b[3] as f64],
        ],
    }
}
pub fn suggest(
    city: &City,
    source: Area,
    mode: Mode,
    direction: Direction,
    extent: usize,
    size: usize,
) -> Result<Suggestion, String> {
    if !city.founded || !(1..=8).contains(&extent) {
        return Err("Select an established city and an expansion scale".into());
    }
    source.lots(size)?;
    let has_development = city.sites.iter().any(|s| s.kind >= 0)
        || !city.serviced.is_empty()
        || city.urban.streets.iter().any(|s| s.commissioned)
        || city.plans.iter().flat_map(|p| &p.projects).any(|p| {
            matches!(p.work, Work::Access | Work::Transport | Work::UrbanAccess)
                && p.status != Status::Cancelled
        });
    if !has_development {
        return Err("Establish the first development plan before expanding the city".into());
    }
    let retained = city
        .urban
        .districts
        .iter()
        .rev()
        .find(|d| d.area.id == source.id);
    let mut settings = Settings {
        style: retained.map_or(Style::ClassicGrid, |d| d.style),
        seed: retained.map_or(1842, |d| d.seed),
        block_size: retained.map_or(2, |d| d.block_size),
        rotation: retained.map_or(0, |d| d.rotation),
        variants: 3,
        expansion: mode,
        master: None,
        anchor: None,
        inner: None,
        hybrid: None,
        selected_seed: retained.map(|d| d.seed),
    };
    let original = bounds(&source);
    let center = [
        (original[0] + original[2]) / 2,
        (original[1] + original[3]) / 2,
    ];
    let delta = extent as i32 * 100;
    if matches!(mode, Mode::Infill | Mode::Redevelopment | Mode::Demolition) {
        return Ok(Suggestion {
            area: source,
            settings,
        });
    }
    let is_ring = mode == Mode::Ring
        || (mode == Mode::Continuation
            && matches!(
                settings.style,
                Style::Bagua | Style::RingRadial | Style::ConcentricSquares
            ));
    let [dx, dz] = direction.vector();
    let mut b = original;
    if is_ring {
        b = [b[0] - delta, b[1] - delta, b[2] + delta, b[3] + delta];
        settings.anchor = Some(center);
        settings.inner = Some(original);
        if !matches!(
            settings.style,
            Style::Bagua | Style::RingRadial | Style::ConcentricSquares
        ) {
            settings.style = Style::RingRadial;
        }
    } else {
        if mode == Mode::Corridor {
            settings.style = Style::LinearTransitSpine;
            settings.rotation = if dz != 0 && dx == 0 { 90 } else { 0 };
        }
        let gap = if mode == Mode::Satellite { 150 } else { 0 };
        let perpendicular = if mode == Mode::Corridor {
            (delta / 2).max(150)
        } else {
            delta
        };
        for (axis, dir) in [dx, dz].into_iter().enumerate() {
            if dir > 0 {
                b[axis] = original[axis + 2] + gap;
                b[axis + 2] = b[axis] + delta;
            } else if dir < 0 {
                b[axis + 2] = original[axis] - gap;
                b[axis] = b[axis + 2] - delta;
            } else {
                let c = center[axis];
                b[axis] = c - perpendicular / 2;
                b[axis + 2] = c + perpendicular / 2;
            }
        }
        if mode == Mode::Satellite {
            settings.style = Style::Polycentric;
        }
    }
    let low = (1 - size as i32 / 2) * 50;
    let high = low + size as i32 * 50;
    for p in &mut b {
        *p = (*p).clamp(low, high);
    }
    if b[2] - b[0] < 100 || b[3] - b[1] < 100 {
        return Err("The survey boundary has no room for that direction and scale".into());
    }
    let key = format!(
        "expansion-{}-{:?}-{:?}-{}",
        city.revision, mode, direction, extent
    )
    .to_lowercase();
    let name = match mode {
        Mode::Ring => "Outer ring".into(),
        Mode::Satellite => format!("{:?} satellite", direction),
        Mode::Corridor => format!("{:?} corridor", direction),
        Mode::Continuation => format!("{} continuation", source.name),
        _ => format!("{:?} district", direction),
    };
    let area = rect(key, name, b);
    area.lots(size)?;
    Ok(Suggestion { area, settings })
}
pub fn save(
    city: &mut City,
    directive: Directive,
    settings: Settings,
    candidate: Candidate,
    reserve: bool,
    size: usize,
) -> Result<(), String> {
    if candidate.proposal.revision != city.revision {
        return Err("City changed since assessment. Generate an updated proposal".into());
    }
    let verified =
        crate::urban_layout::generate(city, directive, settings, size, candidate.proposal.tick)?
            .into_iter()
            .find(|c| c == &candidate)
            .ok_or("Layout changed since assessment")?;
    let id = settings
        .master
        .unwrap_or_else(|| city.urban.next_master + 1);
    let area = verified.proposal.directive.area.clone();
    let streets = verified
        .geometry
        .as_ref()
        .map_or(vec![], |g| g.streets.clone());
    let reserved = if reserve {
        let mut sites: std::collections::BTreeSet<_> = verified
            .geometry
            .as_ref()
            .map_or_else(
                || grid_reserves(city, &verified, size),
                |g| g.reserved.clone(),
            )
            .into_iter()
            .collect();
        sites.extend(verified.proposal.projects.iter().filter_map(|p| p.site));
        sites
            .into_iter()
            .filter(|&site| {
                city.sites[site].kind < 0
                    && !city.sites[site].locked
                    && !city.reserved_for(site, settings.master)
            })
            .collect()
    } else {
        vec![]
    };
    let mut settings = settings;
    settings.selected_seed = Some(verified.seed);
    settings.variants = 1;
    settings.master = Some(id);
    let entry = MasterEntry {
        id,
        area,
        settings,
        family: verified.proposal.directive.family,
        roads: verified.roads,
        streets,
        reserved,
    };
    if let Some(old) = city.urban.future.iter_mut().find(|p| p.id == id) {
        *old = entry;
    } else {
        city.urban.future.push(entry);
        city.urban.next_master = id;
    }
    city.urban.revision += 1;
    city.revision += 1;
    Ok(())
}
pub fn remove(city: &mut City, id: u64, revision: u64) -> Result<(), String> {
    if city.revision != revision {
        return Err("City changed. Refresh the master plan".into());
    }
    let index = city
        .urban
        .future
        .iter()
        .position(|p| p.id == id)
        .ok_or("Unknown future master plan")?;
    city.urban.future.remove(index);
    city.urban.revision += 1;
    city.revision += 1;
    Ok(())
}
fn grid_reserves(city: &City, candidate: &Candidate, size: usize) -> Vec<usize> {
    if candidate.style != Style::GreenFinger {
        return vec![];
    }
    let net = crate::roads::Network::new(size);
    let served: std::collections::BTreeSet<_> = candidate
        .roads
        .iter()
        .flat_map(|id| {
            let link = &net.links[4 + 2 * id];
            [link.from, link.to]
        })
        .collect();
    candidate
        .proposal
        .directive
        .area
        .lots(size)
        .unwrap_or_default()
        .into_iter()
        .filter(|&site| {
            !served.contains(&crate::utilities::node_for(site, size))
                && city.sites[site].kind < 0
                && !city.sites[site].locked
        })
        .collect()
}
pub fn record_grid(city: &mut City, plan: u64, candidate: &Candidate, settings: Settings) {
    let reserved = grid_reserves(city, candidate, city.sites.len().isqrt());
    city.urban.districts.push(District {
        plan,
        area: candidate.proposal.directive.area.clone(),
        style: settings.style,
        seed: candidate.seed,
        block_size: settings.block_size,
        rotation: settings.rotation,
        reserved,
        parcels: vec![],
    });
    if let Some(id) = settings.master {
        city.urban.future.retain(|p| p.id != id);
    }
    city.urban.revision += 1;
}
