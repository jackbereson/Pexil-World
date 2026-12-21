//! Commissioned surface finish is reconstructed from the existing work ledger.
//! No new snapshot field is required, and a stage unlock does not resurface a street.
use crate::management::{City, Directive, Project, Proposal, Status, Work};
use crate::strategy::Stage;
use std::collections::{BTreeMap, BTreeSet};

#[derive(serde::Serialize)]
pub struct Streetscape {
    pub parcels: Vec<u8>,
    pub roads: BTreeMap<usize, u8>,
    pub corridors: Vec<u8>,
}

fn tier(stage: Stage) -> u8 {
    match stage {
        Stage::Settlement => 0,
        Stage::Town => 1,
        Stage::City => 2,
        Stage::Metropolis => 3,
    }
}

impl City {
    pub fn streetscape_report(&self) -> Streetscape {
        let mut parcels = self
            .sites
            .iter()
            .map(|s| {
                if s.kind < 0
                    || s.building
                        .as_ref()
                        .is_some_and(|id| id.contains("/project/"))
                {
                    0
                } else {
                    (s.levels.saturating_sub(1) / 2).min(3)
                }
            })
            .collect::<Vec<_>>();
        let mut roads: BTreeMap<usize, u8> = if self.greenfield {
            self.serviced.iter().map(|&id| (id, 0)).collect()
        } else {
            (0..self.road_modes.len()).map(|id| (id, 0)).collect()
        };
        for street in &self.urban.streets {
            if street.commissioned {
                roads.insert(street.id, 0);
            }
        }
        let corridors = self
            .terrain
            .as_ref()
            .map_or(&[][..], |t| t.corridors.as_slice());
        let mut corridor_finishes = vec![0; corridors.len()];
        let mut completed: Vec<_> = self
            .plans
            .iter()
            .flat_map(|plan| &plan.projects)
            .filter(|p| p.status == Status::Complete)
            .collect();
        completed.sort_by_key(|p| (p.finish.unwrap_or(0), p.id));
        for project in completed {
            let commissioned = project.finish.unwrap_or(0);
            let stage = self
                .strategy
                .milestones
                .iter()
                .filter(|m| m.tick <= commissioned)
                .map(|m| tier(m.stage))
                .max()
                .unwrap_or(0);
            if let Some(corridor) = &project.corridor {
                if let Some(index) = corridors.iter().position(|built| built == corridor) {
                    let finish = if project.work == Work::Streetscape {
                        project.levels.saturating_sub(1).min(3)
                    } else {
                        stage
                    };
                    corridor_finishes[index] = corridor_finishes[index].max(finish);
                }
            }
            if project.work == Work::Streetscape {
                let finish = project.levels.saturating_sub(1).min(3);
                if let Some(site) = project.site {
                    parcels[site] = parcels[site].max(finish);
                }
                for id in &project.roads {
                    if let Some(value) = roads.get_mut(id) {
                        *value = (*value).max(finish);
                    }
                }
            } else if project.work == Work::Demolition {
                if let Some(site) = project.site {
                    parcels[site] = 0;
                }
            } else {
                if project.kind.is_some() && project.work != Work::Repair {
                    if let Some(site) = project.site {
                        parcels[site] = parcels[site].max(stage);
                    }
                }
                if matches!(
                    project.work,
                    Work::Access | Work::Transport | Work::Corridor
                ) {
                    for id in &project.roads {
                        if let Some(value) = roads.get_mut(id) {
                            *value = (*value).max(stage);
                        }
                    }
                }
                if project.work == Work::UrbanAccess {
                    for street in self
                        .urban
                        .streets
                        .iter()
                        .filter(|s| s.project == project.id && s.commissioned)
                    {
                        if let Some(value) = roads.get_mut(&street.id) {
                            *value = (*value).max(stage);
                        }
                    }
                }
            }
        }
        for (index, site) in self.sites.iter().enumerate() {
            if site.kind < 0 {
                parcels[index] = 0;
            }
        }
        Streetscape {
            parcels,
            roads,
            corridors: corridor_finishes,
        }
    }

    pub(crate) fn assess_streetscape(
        &self,
        directive: Directive,
        size: usize,
        tick: u32,
    ) -> Result<Proposal, String> {
        let stage = tier(self.strategy.stage);
        let requested = directive.levels.saturating_sub(1);
        if directive.levels == 0
            || requested > stage
            || directive.budget == 0
            || !(1..=5).contains(&directive.priority)
            || !(1..=100_000).contains(&directive.target)
            || directive.private_growth
            || directive.reserve_service
            || directive.starter_jobs != 0
        {
            return Err("Select a finish unlocked by city progression and a valid budget".into());
        }
        let area = directive.area.lots(size)?;
        if directive.zone.iter().any(|site| !area.contains(site)) {
            return Err("Streetscape parcel outside the selected area".into());
        }
        let report = self.streetscape_report();
        let mut proposal = Proposal {
            revision: self.revision,
            tick,
            directive: directive.clone(),
            projects: vec![],
            cost: 0,
            capacity: 0,
            reserve: None,
            blockers: vec![],
            notes: vec![],
        };
        let mut pending_roads = BTreeSet::new();
        for p in self
            .plans
            .iter()
            .flat_map(|plan| &plan.projects)
            .filter(|p| !matches!(p.status, Status::Complete | Status::Cancelled))
        {
            pending_roads.extend(p.roads.iter().copied());
        }
        let network = crate::roads::Network::new(size);
        let mut routes = BTreeMap::new();
        for (&id, &finish) in &report.roads {
            if finish >= requested || pending_roads.contains(&id) {
                continue;
            }
            let points = if id < crate::plan::segments(size) {
                let link = &network.links[4 + 2 * id];
                let (a, b) = (network.nodes[link.from].pos, network.nodes[link.to].pos);
                [f64::from(a.0 + b.0) / 2., f64::from(a.1 + b.1) / 2.]
            } else if let Some(street) = self.urban.streets.iter().find(|s| s.id == id) {
                street.points[1].map(f64::from)
            } else {
                continue;
            };
            if !directive.area.contains(points[0], points[1]) {
                continue;
            }
            if !directive.roads.is_empty() && !directive.roads.contains(&id) {
                continue;
            }
            routes.insert(id, finish);
        }
        if directive
            .roads
            .iter()
            .any(|id| !report.roads.contains_key(id))
        {
            return Err("Surface work requires a commissioned street".into());
        }
        let mut add = |site: Option<usize>,
                       roads: Vec<usize>,
                       corridor: Option<crate::terrain::Corridor>,
                       old: u8| {
            let units = u64::from(requested - old);
            let length = if let Some(c) = &corridor {
                let a = c.profile.points[0];
                let b = c.profile.points[2];
                (a[0] - b[0]).hypot(a[1] - b[1]).ceil() as u64
            } else if let Some(id) = roads.first() {
                self.urban
                    .road(*id, size)
                    .map_or(100, |street| street.length())
            } else {
                0
            };
            let cost = units
                * if site.is_some() {
                    550
                } else {
                    length.max(1) * 13
                };
            let id = self.next + proposal.projects.len() as u64;
            proposal.projects.push(Project {
                id,
                work: Work::Streetscape,
                site,
                roads,
                road_mode: 0,
                kind: None,
                levels: directive.levels,
                capacity: 1,
                cost,
                duration: 600 * units as u32,
                dependencies: vec![],
                status: Status::Queued,
                start: None,
                finish: None,
                reason: None,
                material_delivered: 0,
                material_paid: 0,
                private_payer: None,
                power_capacity: 0,
                water_capacity: 0,
                bus_stops: None,
                bus_capacity: 0,
                corridor,
            });
        };
        let limit = directive.target as usize;
        let mut count = if directive.zone.is_empty() {
            routes.len().min(limit)
        } else {
            0
        };
        for (id, old) in routes.into_iter().take(count) {
            add(None, vec![id], None, old);
        }
        if directive.roads.is_empty() && directive.zone.is_empty() {
            for (index, corridor) in self.terrain.iter().flat_map(|t| &t.corridors).enumerate() {
                if count >= limit {
                    break;
                }
                let [x, z] = corridor.profile.points[1];
                let old = report.corridors[index];
                let pending = self.plans.iter().flat_map(|p| &p.projects).any(|p| {
                    p.corridor.as_ref() == Some(corridor)
                        && !matches!(p.status, Status::Complete | Status::Cancelled)
                });
                if old < requested && !pending && directive.area.contains(x.into(), z.into()) {
                    add(None, vec![], Some(corridor.clone()), old);
                    count += 1;
                }
            }
        }
        if directive.roads.is_empty() {
            for site in area
                .into_iter()
                .filter(|&site| {
                    self.sites[site].kind >= 0
                        && !self.reserved(site)
                        && report.parcels[site] < requested
                        && (directive.zone.is_empty() || directive.zone.contains(&site))
                })
                .take(limit.saturating_sub(count))
            {
                add(Some(site), vec![], None, report.parcels[site]);
            }
        }
        proposal.cost = proposal.projects.iter().map(|p| p.cost).sum();
        proposal.capacity = proposal.projects.len() as u32;
        if proposal.projects.is_empty() {
            proposal
                .blockers
                .push("No eligible commissioned parcels or roads need this finish".into());
        }
        if proposal.cost > directive.budget
            || proposal.cost > self.treasury.saturating_sub(self.committed)
            || proposal.cost > self.strategy.allocation_remaining(directive.family)
        {
            proposal
                .blockers
                .push("Insufficient available budget for surface improvements".into());
        }
        proposal.notes.push(
            "Finish improvements preserve street class, lane directions and existing buildings"
                .into(),
        );
        Ok(proposal)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::management::{Area, Family, Metrics};

    #[test]
    fn assessed_surface_work_retains_existing_finish_until_commission() {
        for (stage, quality) in [(Stage::Town, 1), (Stage::City, 2), (Stage::Metropolis, 3)] {
            verify_commission(stage, quality);
        }
    }

    fn verify_commission(stage: Stage, quality: u8) {
        let size = 12;
        let mut kinds = vec![-1; size * size];
        kinds[65] = 0;
        let mut city = City::new(
            "surface-city".into(),
            true,
            &kinds,
            vec![1; kinds.len()],
            vec![false; kinds.len()],
            vec![0; crate::plan::segments(size)],
        )
        .unwrap();
        city.strategy.stage = stage;
        let area = Area {
            id: "district".into(),
            name: "District".into(),
            polygon: vec![[-300., -300.], [350., -300.], [350., 350.], [-300., 350.]],
        };
        let directive = Directive {
            area,
            family: Family::Streetscape,
            target: 1,
            levels: quality + 1,
            budget: 20_000,
            priority: 3,
            starter_jobs: 0,
            private_growth: false,
            utility: None,
            service: None,
            bus_capacity: 24,
            reserve_service: false,
            zone: vec![],
            roads: vec![0],
            road_mode: 0,
        };
        let proposal = city.assess(directive.clone(), size, 0).unwrap();
        assert!(proposal.blockers.is_empty(), "{:?}", proposal.blockers);
        assert_eq!(city.streetscape_report().roads[&0], 0);
        let mut locked = directive.clone();
        locked.levels = quality + 2;
        assert!(city.assess(locked, size, 0).is_err());
        let budget = city.treasury;
        let original_modes = city.road_modes.clone();
        city.approve(proposal.clone(), size, 0, Metrics::default())
            .unwrap();
        assert_eq!(city.committed, proposal.cost);
        assert_eq!(city.streetscape_report().roads[&0], 0);
        city.plans[0].projects[0].material_delivered = proposal.cost.div_ceil(100);
        city.advance(1, size, &BTreeSet::new());
        assert_eq!(city.plans[0].projects[0].status, Status::Building);
        assert_eq!(city.streetscape_report().roads[&0], 0);
        city.advance(2000, size, &BTreeSet::new());
        assert_eq!(city.plans[0].projects[0].status, Status::Complete);
        assert_eq!(city.streetscape_report().roads[&0], quality);
        assert_eq!(city.road_modes, original_modes);
        assert_eq!(city.treasury + proposal.cost, budget);
        assert_eq!(city.committed, 0);
        let mut parcel = directive;
        parcel.roads.clear();
        parcel.zone = vec![65];
        parcel.target = 1;
        // A deliberately selected parcel should not add an unrelated road.
        let proposal = city.assess(parcel, size, 2000).unwrap();
        assert_eq!(proposal.projects.len(), 1);
        assert!(proposal.projects.iter().all(|p| p.site == Some(65)));
        city.approve(proposal.clone(), size, 2000, Metrics::default())
            .unwrap();
        city.plans[1].projects[0].material_delivered = proposal.cost.div_ceil(100);
        city.advance(2001, size, &BTreeSet::new());
        assert_eq!(city.streetscape_report().parcels[65], 0);
        city.advance(4000, size, &BTreeSet::new());
        assert_eq!(city.streetscape_report().parcels[65], quality);
        assert_eq!(city.sites[65].kind, 0);
    }

    #[test]
    fn diagonal_surface_improvement_does_not_append_a_second_corridor() {
        let size = 32;
        let kinds = vec![-1; size * size];
        let mut city = City::new(
            "corridor-finish".into(),
            true,
            &kinds,
            vec![1; kinds.len()],
            vec![false; kinds.len()],
            vec![0; crate::plan::segments(size)],
        )
        .unwrap();
        let mut terrain = crate::terrain::Terrain::generate(size, 1842);
        let mut network = crate::roads::Network::new(size);
        terrain.filter(&mut network, size, None);
        let area = Area {
            id: "diagonal".into(),
            name: "Diagonal".into(),
            polygon: vec![
                [-620., -620.],
                [-300., -620.],
                [-300., -300.],
                [-620., -300.],
            ],
        };
        let corridor = terrain
            .diagonal_candidates(&network, size, &area)
            .into_iter()
            .next()
            .expect("surveyed diagonal corridor");
        terrain.corridors.push(corridor.clone());
        city.terrain = Some(terrain);
        city.greenfield = true;
        city.strategy.stage = Stage::Town;
        let directive = Directive {
            area,
            family: Family::Streetscape,
            target: 1,
            levels: 2,
            budget: 20_000,
            priority: 3,
            starter_jobs: 0,
            private_growth: false,
            utility: None,
            service: None,
            bus_capacity: 24,
            reserve_service: false,
            zone: vec![],
            roads: vec![],
            road_mode: 0,
        };
        let proposal = city.assess(directive, size, 0).unwrap();
        assert!(proposal.blockers.is_empty(), "{:?}", proposal.blockers);
        assert_eq!(proposal.projects[0].corridor.as_ref(), Some(&corridor));
        city.approve(proposal.clone(), size, 0, Metrics::default())
            .unwrap();
        city.plans[0].projects[0].material_delivered = proposal.cost.div_ceil(100);
        city.advance(1, size, &BTreeSet::new());
        city.advance(1000, size, &BTreeSet::new());
        assert_eq!(city.plans[0].projects[0].status, Status::Complete);
        assert_eq!(city.terrain.as_ref().unwrap().corridors, vec![corridor]);
        assert_eq!(city.streetscape_report().corridors, vec![1]);
    }
}
