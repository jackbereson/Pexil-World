//! Campaign locations share one clock. Offscreen cities retain the complete
//! simulation and exchange finite inventories through timed regional routes.
use crate::{
    management::{Area, City, Command},
    population::Population,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};

const REGIONAL_CAPITAL: u64 = 10_000_000;
const REGIONAL_MATERIAL: u64 = 12_000;
const REGIONAL_RAW: u64 = 300_000;
const REGIONAL_GOODS: u64 = 150_000;

#[derive(Clone, Serialize, Deserialize)]
pub struct Location {
    pub id: String,
    pub name: String,
    pub position: [f32; 2],
    pub specialization: String,
    pub city: Option<String>,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Connection {
    pub id: u64,
    pub from: String,
    pub to: String,
    pub capacity: u64,
    pub cost: u64,
    pub finish: u32,
    pub complete: bool,
}
#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Cargo {
    Material,
    Goods,
    Raw,
}
impl Cargo {
    fn price(self) -> u64 {
        match self {
            Self::Material => 45,
            Self::Goods => 30,
            Self::Raw => 12,
        }
    }
    fn stock(self, city: &City) -> u64 {
        match self {
            Self::Material => city.economy.materials,
            Self::Goods => city.logistics.external_goods,
            Self::Raw => city.logistics.raw,
        }
    }
    fn stock_mut(self, city: &mut City) -> &mut u64 {
        match self {
            Self::Material => &mut city.economy.materials,
            Self::Goods => &mut city.logistics.external_goods,
            Self::Raw => &mut city.logistics.raw,
        }
    }
    fn product(self, firm: &crate::logistics::Business) -> u64 {
        match self {
            Self::Material => firm.material,
            Self::Goods => firm.goods,
            Self::Raw => firm.raw,
        }
    }
    fn product_mut(self, firm: &mut crate::logistics::Business) -> &mut u64 {
        match self {
            Self::Material => &mut firm.material,
            Self::Goods => &mut firm.goods,
            Self::Raw => &mut firm.raw,
        }
    }
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Delivery {
    pub id: u64,
    pub route: u64,
    pub from: String,
    pub to: String,
    pub cargo: Cargo,
    pub quantity: u64,
    pub payment: u64,
    pub seller: Option<usize>,
    pub departure: u32,
    pub arrival: u32,
    pub delivered: bool,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum World {
    EarthOrbit,
    Moon,
    Mars,
    TideGarden,
    StoneRing,
}
impl World {
    fn flight(self) -> u32 {
        match self {
            Self::EarthOrbit => 3600,
            Self::Moon => 7200,
            Self::Mars => 14400,
            Self::TideGarden => 28800,
            Self::StoneRing => 43200,
        }
    }
}
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Species {
    #[default]
    Human,
    Nymari,
    Kharuun,
}
impl Species {
    fn supported_per_unit(self) -> u64 {
        match self {
            Self::Human => 4,
            Self::Nymari => 3,
            Self::Kharuun => 5,
        }
    }
    fn recycle_factor(self) -> u64 {
        match self {
            Self::Nymari => 3,
            _ => 1,
        }
    }
}
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Payload {
    #[default]
    Material,
    LifeSupport,
    Raw,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Colony {
    pub world: World,
    pub species: Species,
    pub supply: u64,
    pub consumed: u64,
    pub recycled: u64,
    pub recycler_ticks: u64,
    pub operating: bool,
}
impl Colony {
    fn migration_cap(&self) -> usize {
        if self.operating {
            (self.supply * self.species.supported_per_unit() / 3).min(100_000) as usize
        } else {
            0
        }
    }
}
#[derive(Clone, Default, Serialize, Deserialize)]
pub struct SpaceProgram {
    pub research_ticks: u64,
    pub lab_staff: u32,
    pub pad_staff: u32,
    pub expenditure: u64,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MissionStatus {
    Assembly,
    Flight,
    Delivered,
    Cancelled,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Mission {
    pub id: u64,
    pub city: String,
    pub plan: u64,
    pub project: u64,
    pub target: World,
    pub payload: u64,
    pub status: MissionStatus,
    pub departure: Option<u32>,
    pub arrival: Option<u32>,
}
// Previous campaign snapshot layout, used to restore the regional prototype.
#[derive(Serialize, Deserialize)]
pub struct LegacyCampaign {
    locations: Vec<Location>,
    offscreen: BTreeMap<String, Population>,
    routes: Vec<Connection>,
    deliveries: Vec<Delivery>,
    capital: u64,
    material: u64,
    raw: u64,
    goods: u64,
    initial_funds: i64,
    next: u64,
}
#[derive(Serialize, Deserialize)]
pub struct LegacySpaceCampaign {
    locations: Vec<Location>,
    offscreen: BTreeMap<String, Population>,
    routes: Vec<Connection>,
    deliveries: Vec<Delivery>,
    capital: u64,
    material: u64,
    raw: u64,
    goods: u64,
    initial_funds: i64,
    programs: BTreeMap<String, SpaceProgram>,
    missions: Vec<Mission>,
    surveyed: BTreeSet<World>,
    orbital_stock: BTreeMap<World, u64>,
    next: u64,
}
#[derive(Serialize, Deserialize)]
pub struct Campaign {
    pub locations: Vec<Location>,
    pub offscreen: BTreeMap<String, Population>,
    pub routes: Vec<Connection>,
    pub deliveries: Vec<Delivery>,
    pub capital: u64,
    pub material: u64,
    pub raw: u64,
    pub goods: u64,
    pub initial_funds: i64,
    pub programs: BTreeMap<String, SpaceProgram>,
    pub missions: Vec<Mission>,
    pub surveyed: BTreeSet<World>,
    pub orbital_stock: BTreeMap<World, u64>,
    pub orbital_support: BTreeMap<World, u64>,
    pub orbital_raw: BTreeMap<World, u64>,
    pub payloads: BTreeMap<u64, Payload>,
    pub world_locations: BTreeMap<String, World>,
    pub colonies: BTreeMap<String, Colony>,
    pub licenses: BTreeSet<World>,
    pub diplomatic_funds: u64,
    #[serde(skip)]
    pub station: crate::station::Station,
    #[serde(skip)]
    pub frontier: crate::frontier::Frontier,
    next: u64,
}
#[derive(Deserialize)]
#[serde(tag = "command", rename_all = "snake_case")]
pub enum RegionalCommand {
    StationDeck { request: Option<crate::station::Request>, #[serde(default)] deck: usize },
    #[serde(rename = "campaign_state")]
    State,
    #[serde(rename = "campaign_dispatch")]
    Dispatch { fleet: usize, sector: u16, orders: u32 },
    #[serde(rename = "campaign_atlas")]
    Atlas { sector: u16 },
    #[serde(rename = "campaign_surface")]
    Surface { body: String, resolution: u16 },
    #[serde(rename = "campaign_footprints")]
    Footprints { #[serde(default)] detail: Option<String> },
    #[serde(rename = "campaign_surface_tile")]
    SurfaceTile {body:String, face:u8, depth:u8, x:u16, y:u16},
    #[serde(rename = "campaign_found")]
    Found {
        location: String,
        name: String,
        budget: u64,
        #[serde(default)]
        species: Species,
    },
    #[serde(rename = "campaign_found_at")]
    FoundAt { body: String, position: [f32; 2], name: String, budget: u64, #[serde(default)] species: Species },
    #[serde(rename = "campaign_founding_preview")]
    FoundingPreview { body:String, position:[f32;2], budget:u64 },
    #[serde(rename = "campaign_auto_territory")]
    AutoTerritory { city: String, enabled: bool },
    #[serde(rename = "campaign_migrate_territories")]
    MigrateTerritories,
    #[serde(rename = "campaign_auto_states")]
    AutoStates { #[serde(default)] offset: usize },
    #[serde(rename = "campaign_manage_city")]
    ManageCity { city: String, action: Box<Command> },
    #[serde(rename = "campaign_switch")]
    Switch { city: String },
    #[serde(rename = "campaign_connect")]
    Connect { city: String },
    #[serde(rename = "campaign_launch")]
    Launch {
        target: World,
        payload: u64,
        #[serde(default)]
        cargo: Payload,
    },
    #[serde(rename = "campaign_license")]
    License { world: World },
    #[serde(rename = "campaign_trade")]
    Trade {
        from: String,
        to: String,
        cargo: Cargo,
        quantity: u64,
    },
}
impl Campaign {
    fn atlas_home<'a>(&'a self, active: &'a Population) -> &'a Population {
        self.locations
            .first()
            .and_then(|location| location.city.as_deref())
            .and_then(|id| self.population(active, id).ok())
            .unwrap_or(active)
    }
    fn atlas_seed(&self, active: &Population) -> u32 {
        self.atlas_home(active).world_seed()
    }
    pub fn from_legacy(old: LegacyCampaign) -> Self {
        Self {
            locations: old.locations,
            offscreen: old.offscreen,
            routes: old.routes,
            deliveries: old.deliveries,
            capital: old.capital,
            material: old.material,
            raw: old.raw,
            goods: old.goods,
            initial_funds: old.initial_funds,
            next: old.next,
            programs: BTreeMap::new(),
            missions: vec![],
            surveyed: BTreeSet::new(),
            orbital_stock: BTreeMap::new(),
            orbital_support: BTreeMap::new(),
            orbital_raw: BTreeMap::new(),
            payloads: BTreeMap::new(),
            world_locations: BTreeMap::new(),
            colonies: BTreeMap::new(),
            licenses: BTreeSet::new(),
            diplomatic_funds: 0,
            frontier: Default::default(),
            station: Default::default(),
        }
    }
    pub fn from_space_legacy(old: LegacySpaceCampaign) -> Self {
        let mut campaign = Self {
            locations: old.locations,
            offscreen: old.offscreen,
            routes: old.routes,
            deliveries: old.deliveries,
            capital: old.capital,
            material: old.material,
            raw: old.raw,
            goods: old.goods,
            initial_funds: old.initial_funds,
            programs: old.programs,
            missions: old.missions,
            surveyed: old.surveyed,
            orbital_stock: old.orbital_stock,
            next: old.next,
            orbital_support: BTreeMap::new(),
            orbital_raw: BTreeMap::new(),
            payloads: BTreeMap::new(),
            world_locations: BTreeMap::new(),
            colonies: BTreeMap::new(),
            licenses: BTreeSet::new(),
            diplomatic_funds: 0,
            frontier: Default::default(),
            station: Default::default(),
        };
        for world in campaign.surveyed.clone() {
            campaign.discover(world,false);
        }
        campaign
    }
    fn discover(&mut self, world: World, dynamic:bool) {
        if dynamic {return;}
        let (id, name, position, specialization) = match world {
            World::EarthOrbit => return,
            World::Moon => (
                "moon-base",
                "Moon · landing zone",
                [0.11, 0.15],
                "Sealed habitat",
            ),
            World::Mars => (
                "mars-base",
                "Mars · landing zone",
                [0.87, 0.75],
                "Cold desert habitat",
            ),
            World::TideGarden => (
                "tide-garden",
                "Tide Garden",
                [0.85, 0.08],
                "Nymari homeworld",
            ),
            World::StoneRing => (
                "stone-ring",
                "Stone Ring",
                [0.47, 0.89],
                "Kharuun homeworld",
            ),
        };
        if self.world_locations.insert(id.into(), world).is_none() {
            self.locations.push(Location {
                id: id.into(),
                name: name.into(),
                position,
                specialization: specialization.into(),
                city: None,
            });
        }
    }
    pub fn habitat(&self, population: &Population) -> (usize, bool) {
        population
            .management
            .as_ref()
            .and_then(|c| self.colonies.get(&c.id))
            .map_or((100_000, true), |c| (c.migration_cap(), c.operating))
    }
    pub fn new(active: &Population) -> Result<Self, String> {
        let city = active
            .management
            .as_ref()
            .ok_or("Initialize a city to begin regional planning")?;
        Ok(Self {
            locations: if !city.founded {vec![]} else if let Some(t)=&city.territory {vec![Location{id:city.id.clone(),name:city.name.clone(),position:t.position,specialization:"City territory".into(),city:Some(city.id.clone())}]} else {vec![
                Location {
                    id: "neon-bay".into(),
                    name: city.name.clone(),
                    position: [0.26, 0.42],
                    specialization: "River valley".into(),
                    city: Some(city.id.clone()),
                },
                Location {
                    id: "prism-coast".into(),
                    name: "Prism Coast".into(),
                    position: [0.72, 0.25],
                    specialization: "Harbor and trade".into(),
                    city: None,
                },
                Location {
                    id: "iron-ridge".into(),
                    name: "Iron Ridge".into(),
                    position: [0.62, 0.66],
                    specialization: "Materials and industry".into(),
                    city: None,
                },
                Location {
                    id: "sunreach".into(),
                    name: "Sunreach".into(),
                    position: [0.16, 0.78],
                    specialization: "Research and solar energy".into(),
                    city: None,
                },
            ]},
            offscreen: BTreeMap::new(),
            routes: vec![],
            deliveries: vec![],
            capital: REGIONAL_CAPITAL,
            material: REGIONAL_MATERIAL,
            raw: REGIONAL_RAW,
            goods: REGIONAL_GOODS,
            initial_funds: active.total_funds() + REGIONAL_CAPITAL as i64,
            next: 1,
            programs: BTreeMap::new(),
            missions: vec![],
            surveyed: BTreeSet::new(),
            orbital_stock: BTreeMap::new(),
            orbital_support: BTreeMap::new(),
            orbital_raw: BTreeMap::new(),
            payloads: BTreeMap::new(),
            world_locations: BTreeMap::new(),
            colonies: BTreeMap::new(),
            licenses: BTreeSet::new(),
            diplomatic_funds: 0,
            frontier: Default::default(),
            station: Default::default(),
        })
    }
    fn population<'a>(
        &'a self,
        active: &'a Population,
        id: &str,
    ) -> Result<&'a Population, String> {
        if active.management.as_ref().is_some_and(|c| c.id == id) {
            Ok(active)
        } else {
            self.offscreen
                .get(id)
                .ok_or_else(|| "Unknown settlement".into())
        }
    }
    fn city<'a>(&'a self, active: &'a Population, id: &str) -> Result<&'a City, String> {
        Ok(self.population(active, id)?.management.as_ref().unwrap())
    }
    fn city_mut<'a>(&'a mut self, active: &'a mut Population, id: &str) -> &'a mut City {
        let pop = if active.management.as_ref().is_some_and(|c| c.id == id) {
            active
        } else {
            self.offscreen.get_mut(id).unwrap()
        };
        pop.management.as_mut().unwrap()
    }
    pub fn view(&self, active: &Population) -> Value {
        let active_city = active.management.as_ref().unwrap();
        let cities:Vec<_>=std::iter::once(active).chain(self.offscreen.values()).filter(|pop|pop.management.as_ref().is_some_and(|city|city.founded)).map(|pop|{
            let c=pop.management.as_ref().unwrap();
            let projects=c.plans.iter().flat_map(|p|&p.projects);
            json!({"id":c.id,"name":c.name,"tick":pop.clock(),"seed":pop.world_seed(),"size":pop.world_size(),"territory":c.territory,"residents":pop.resident_count(),"treasury":c.treasury,"committed":c.committed,
                "housing":c.sites.iter().map(|s|s.housing()).sum::<u32>(),"jobs":c.sites.iter().enumerate().map(|(id,_)|c.job_capacity(id)).sum::<u32>(),
                "materials":c.economy.materials,"goods":c.logistics.external_goods,"raw":c.logistics.raw,"production":c.logistics.material_produced,
                "revision":c.revision,"built":c.sites.iter().filter(|s|s.building.is_some() && s.levels>0).count(),
                "queued":projects.clone().filter(|p|p.status==crate::management::Status::Queued).count(),
                "building":projects.clone().filter(|p|p.status==crate::management::Status::Building).count(),
                "blocked":projects.clone().filter(|p|p.status==crate::management::Status::Blocked).count(),
                "projects":projects.clone().filter(|p|p.status!=crate::management::Status::Cancelled).count(),"complete":projects.filter(|p|p.status==crate::management::Status::Complete).count(),"funds":pop.total_funds()})
        }).collect();
        let escrow = self
            .deliveries
            .iter()
            .filter(|d| !d.delivered)
            .map(|d| d.payment)
            .sum::<u64>();
        let funds = active.total_funds()
            + self
                .offscreen
                .values()
                .map(Population::total_funds)
                .sum::<i64>()
            + self.capital as i64
            + escrow as i64
            + self.diplomatic_funds as i64
            + self.station.operations.funds();
        let unlocked_worlds: Vec<_> = [
            World::EarthOrbit,
            World::Moon,
            World::Mars,
            World::TideGarden,
            World::StoneRing,
        ]
        .into_iter()
        .filter(|&world| self.check_destination(&active_city.id, world).is_ok())
        .collect();
        json!({"station_exterior":self.station.exterior(active.clock()),"frontier":self.frontier.view(self.atlas_seed(active)),"unlocked_worlds":unlocked_worlds,"active":active_city.id,"tick":active.clock(),"locations":self.locations,"cities":cities,"routes":self.routes,"deliveries":self.deliveries,"capital":self.capital,"material":self.material,"raw":self.raw,"goods":self.goods,"escrow":escrow,"funds":funds,"initial_funds":self.initial_funds,"programs":self.programs,"missions":self.missions,"surveyed":self.surveyed,"orbital_stock":self.orbital_stock,"orbital_support":self.orbital_support,"orbital_raw":self.orbital_raw,"payloads":self.payloads,"world_locations":self.world_locations,"colonies":self.colonies,"licenses":self.licenses,"diplomatic_funds":self.diplomatic_funds})
    }
    fn found(
        &mut self,
        active: &mut Population,
        location: &str,
        name: String,
        budget: u64,
        species: Species,
        dynamic: bool,
    ) -> Result<(), String> {
        let index = self
            .locations
            .iter()
            .position(|l| l.id == location && l.city.is_none())
            .ok_or("Choose an unclaimed settlement site")?;
        if !(150_000..=if dynamic{10_000_000_000}else{500_000}).contains(&budget) {
            return Err("Choose a valid settlement budget".into());
        }
        let world = self.world_locations.get(location).copied();
        if world.is_none() && species != Species::Human {
            return Err("Choose an offworld colony for a licensed native species".into());
        }
        if let Some(world) = world {
            if !self.surveyed.contains(&world)
                || self.orbital_stock.get(&world).copied().unwrap_or(0) < 100
                || self.orbital_support.get(&world).copied().unwrap_or(0) < 40
            {
                return Err("Founding requires a surveyed landing site, 100 delivered material units and 40 life-support kits".into());
            }
            if matches!(world, World::TideGarden | World::StoneRing)
                && !self.licenses.contains(&world)
            {
                return Err("Negotiate a settlement license with the native polity first".into());
            }
        }
        if (species == Species::Nymari && !self.licenses.contains(&World::TideGarden))
            || (species == Species::Kharuun && !self.licenses.contains(&World::StoneRing))
        {
            return Err("A native-polity license is required for this resident species".into());
        }
        let origin = active.management.as_ref().unwrap();
        if origin.treasury.saturating_sub(origin.committed) < budget {
            return Err("Insufficient uncommitted capital in the founding city".into());
        }
        let id = format!("{}/{}", self.locations[0].city.as_ref().unwrap(), location);
        let size = if dynamic{12}else{active.world_size()};
        let base_seed = if world.is_none() { self.atlas_seed(active) } else { active.world_seed() };
        let seed = if dynamic {base_seed ^ self.locations[index].position[0].to_bits().rotate_left(11) ^ self.locations[index].position[1].to_bits().rotate_right(7)} else {base_seed.wrapping_add(index as u32 * 104729)};
        let tick = active.clock();
        let mut pop = Population::new(0, seed, size, &vec![-1; size * size]);
        pop.align_clock(tick);
        pop.management_command(Command::Initialize {
            id: id.clone(),
            founded: false,
            levels: vec![1; size * size],
            locks: vec![false; size * size],
            view_only: true,
        })?;
        pop.management.as_mut().unwrap().event_world = world;
        if dynamic {
            let territory=crate::territory::Territory{body:world.map_or("terra".to_string(),|w|serde_json::to_value(w).unwrap().as_str().unwrap().to_string()),position:self.locations[index].position,owner:id.clone(),auto:false,revision:0,surface_seed:Some(self.atlas_seed(active))};
            let terrain=crate::territory::survey_surface(size,&territory)?;
            pop.management.as_mut().unwrap().territory=Some(territory);pop.install_planet_survey(terrain);
        }
        let organic = world.is_none() && self.atlas_home(active).management.as_ref().unwrap().terrain.is_some();
        if !dynamic && (organic || matches!(world,Some(World::Moon|World::Mars))) {
            let kind=if matches!(world,Some(World::Moon|World::Mars)){crate::terrain::SurveyKind::Crater}else{crate::terrain::SurveyKind::River};
            pop.management_command(Command::SurveyTerrain { seed, kind })?;
        }
        let area = Area {
            id: "startup".into(),
            name: "Starter district".into(),
            polygon: if dynamic{vec![[-250.,-250.],[350.,-250.],[350.,350.],[-250.,350.]]}else{vec![[-100., -100.], [200., -100.], [200., 200.], [-100., 200.]]},
        };
        pop.management_command(Command::Found {
            name,
            budget,
            area: area.clone(),
        })?;
        let starter_budget=if dynamic{budget}else{150_000};
        let directive=serde_json::from_value(json!({"area":area,"family":"residential","target":12,"starter_jobs":16,"levels":1,"budget":starter_budget,"priority":3,"reserve_service":false,"zone":[],"roads":[],"road_mode":0})).map_err(|e|e.to_string())?;
        let proposal = pop
            .management
            .as_ref()
            .unwrap()
            .assess(directive, size, tick)?;
        if !proposal.blockers.is_empty() {
            return Err(format!(
                "Starter plan blocked: {}",
                proposal.blockers.join(", ")
            ));
        }
        pop.management_command(Command::Approve { proposal })?;
        let specialized = match if dynamic{""}else{location} {
            "prism-coast" => Some(("logistics", 24)),
            "iron-ridge" => Some(("industry", 24)),
            "sunreach" => Some(("utility", 200)),
            _ => None,
        };
        if let Some((family, target)) = specialized {
            let area = pop
                .management
                .as_ref()
                .unwrap()
                .areas
                .iter()
                .find(|a| a.id == "startup")
                .unwrap()
                .clone();
            let directive=serde_json::from_value(json!({"area":area,"family":family,"target":target,"utility":"power","levels":1,"budget":75000,"priority":3,"reserve_service":false,"zone":[],"roads":[],"road_mode":0})).map_err(|e|e.to_string())?;
            let proposal = pop
                .management
                .as_ref()
                .unwrap()
                .assess(directive, size, tick)?;
            if !proposal.blockers.is_empty() {
                return Err(format!(
                    "Specialization blocked: {}",
                    proposal.blockers.join(", ")
                ));
            }
            pop.management_command(Command::Approve { proposal })?;
        }
        if let Some(world) = world {
            let new_city = pop.management.as_mut().unwrap();
            new_city.economy.materials = self
                .orbital_stock
                .get(&world)
                .copied()
                .unwrap_or(0)
                .min(600);
            new_city.logistics.raw = self.orbital_raw.get(&world).copied().unwrap_or(0);
            new_city.logistics.external_goods = 0;
        }
        let new_city = pop.management.as_ref().unwrap();
        let endowment = (new_city.economy.initial_total - budget as i64) as u64;
        if self.capital < endowment
            || (world.is_none()
                && (self.material < new_city.economy.materials
                    || self.raw < new_city.logistics.raw
                    || self.goods < new_city.logistics.external_goods))
        {
            return Err("Regional founding reserves exhausted".into());
        }
        self.capital -= endowment;
        if let Some(world) = world {
            *self.orbital_stock.entry(world).or_default() -= new_city.economy.materials;
            *self.orbital_raw.entry(world).or_default() -= new_city.logistics.raw;
            let supply = self.orbital_support.remove(&world).unwrap_or(0);
            self.colonies.insert(
                id.clone(),
                Colony {
                    world,
                    species,
                    supply,
                    consumed: 0,
                    recycled: 0,
                    recycler_ticks: 0,
                    operating: true,
                },
            );
        } else {
            self.material -= new_city.economy.materials;
            self.raw -= new_city.logistics.raw;
            self.goods -= new_city.logistics.external_goods;
        }
        let origin = active.management.as_mut().unwrap();
        origin.treasury -= budget;
        origin.economy.initial_total -= budget as i64;
        origin
            .economy
            .post(tick, "treasury", &format!("settlement/{id}"), budget);
        origin.revision += 1;
        self.locations[index].city = Some(id.clone());
        self.locations[index].name = new_city.name.clone();
        self.offscreen.insert(id, pop);
        Ok(())
    }
    fn found_at(&mut self,active:&mut Population,body:String,position:[f32;2],name:String,budget:u64,species:Species)->Result<(),String>{
        use crate::territory::{Territory,overlaps,valid_position};
        if name.trim().is_empty()||name.len()>100||!(100_000..=10_000_000_000).contains(&budget){return Err("Choose a valid name and founding budget".into());}
        if !valid_position(position){return Err("Choose a valid surface coordinate".into());}
        let preview=self.founding_preview(active,&body,position,budget);
        if let Some(blocker)=preview["blockers"].as_array().and_then(|a|a.first()).and_then(Value::as_str){return Err(blocker.into());}
        let world=match body.as_str(){"terra"=>None,"moon"=>Some(World::Moon),"mars"=>Some(World::Mars),"tide_garden"=>Some(World::TideGarden),"stone_ring"=>Some(World::StoneRing),_=>return Err("This body cannot host a surface city".into())};
        for location in self.locations.iter().filter(|loc|loc.city.is_some()){
            if self.world_locations.get(&location.id).copied()==world && overlaps(position,location.position){return Err(format!("The proposed maximum territory overlaps {}",location.name));}
        }
        if !active.management.as_ref().is_some_and(|c|c.founded){
            if world.is_some()||species!=Species::Human||active.world_size()!=12{return Err("Start the first 12 × 12 city on Terra".into());}
            let before=active.total_funds();
            let id=active.management.as_ref().unwrap().id.clone();
            let territory=Territory{body,position,owner:id.clone(),auto:false,revision:0,surface_seed:Some(self.atlas_seed(active))};
            let terrain=crate::territory::survey_surface(12,&territory)?;
            if terrain.cells.iter().filter(|c|!c.protected).count()<48{return Err("Choose a site with sufficient developable land for a starting city".into());}
            active.install_planet_survey(terrain);
            let area=Area{id:"startup".into(),name:"Starter district".into(),polygon:vec![[-250.,-250.],[350.,-250.],[350.,350.],[-250.,350.]]};
            active.management_command(Command::Found{name:name.clone(),budget,area})?;
            let city=active.management.as_mut().unwrap();
            city.territory=Some(territory);
            let id=city.id.clone();self.locations.clear();self.locations.push(Location{id:id.clone(),name,position,specialization:"City territory".into(),city:Some(id)});
            self.initial_funds+=active.total_funds()-before;
            return Ok(());
        }
        let id=format!("settlement-{}",self.next);
        self.locations.push(Location{id:id.clone(),name:name.clone(),position,specialization:"City territory".into(),city:None});
        if let Some(world)=world {self.world_locations.insert(id.clone(),world);}
        if let Err(error)=self.found(active,&id,name,budget,species,true){self.locations.pop();self.world_locations.remove(&id);return Err(error);}
        self.next+=1;
        // Empty legacy markers cannot reserve territory or constrain subsequent free placement.
        self.migrate_territories(active);
        Ok(())
    }
    fn migrate_territories(&mut self,active:&mut Population) {
        for loc in self.locations.iter().filter(|l|l.city.is_some()) {
            let Some(city_id)=loc.city.as_ref() else {continue;};
            let city=if active.management.as_ref().is_some_and(|c|c.id==*city_id){active.management.as_mut()}else{self.offscreen.get_mut(city_id).and_then(|p|p.management.as_mut())};
            if let Some(city)=city.filter(|c|c.territory.is_none()){
                let body=self.world_locations.get(&loc.id).map_or("terra".into(),|w|serde_json::to_value(w).unwrap().as_str().unwrap().into());
                city.territory=Some(crate::territory::Territory{body,position:loc.position,owner:city.id.clone(),auto:false,revision:0,surface_seed:None});
            }
        }
        self.locations.retain(|l|l.city.is_some());
    }
    fn founding_preview(&self,active:&Population,body:&str,position:[f32;2],budget:u64)->Value {
        let mut blockers=Vec::new();
        let world=match body{"terra"=>None,"moon"=>Some(World::Moon),"mars"=>Some(World::Mars),"tide_garden"=>Some(World::TideGarden),"stone_ring"=>Some(World::StoneRing),_=>{blockers.push("This body cannot host a surface city".into());None}};
        if !crate::territory::valid_position(position){blockers.push("Choose a valid planetary coordinate".into());}
        else {for location in self.locations.iter().filter(|l|l.city.is_some()) {if self.world_locations.get(&location.id).copied()==world&&crate::territory::overlaps(position,location.position){blockers.push(format!("Reserved territory overlaps {}",location.name));}}}
        let city=active.management.as_ref().unwrap();
        if !city.founded && world.is_some(){blockers.push("Establish the first city on Terra".into());}
        if !(100_000..=10_000_000_000).contains(&budget){blockers.push("Choose a valid founding budget".into());}
        if city.founded && (budget<150_000||budget>city.treasury.saturating_sub(city.committed)){blockers.push("Insufficient uncommitted founding capital".into());}
        if let Some(world)=world{
            if !self.surveyed.contains(&world)||self.orbital_stock.get(&world).copied().unwrap_or(0)<100||self.orbital_support.get(&world).copied().unwrap_or(0)<40{blockers.push("Survey and deliver the required landing supplies".into());}
            if matches!(world,World::TideGarden|World::StoneRing)&&!self.licenses.contains(&world){blockers.push("Settlement license required".into());}
        }
        let mut buildable=0;
        let mut starter_cost=0;
        let mut water=0;
        let mut floodplain=0;
        let mut elevation_range=0;
        if blockers.is_empty(){
            let territory=crate::territory::Territory{body:body.into(),position,owner:String::new(),auto:false,revision:0,surface_seed:Some(self.atlas_seed(active))};
            if let Ok(terrain)=crate::territory::survey_surface(12,&territory){
                buildable=terrain.cells.iter().filter(|c|!c.protected).count();
                water=terrain.cells.iter().filter(|c|c.water).count();
                floodplain=terrain.cells.iter().filter(|c|c.floodplain).count();
                let elevations=terrain.cells.iter().filter(|c|!c.water).map(|c|c.elevation);
                if let (Some(low),Some(high))=(elevations.clone().min(),elevations.max()){elevation_range=high-low;}
                if buildable<48{blockers.push("Select a starting area with at least 48 developable plots".into());}
                else {
                    let result=(||->Result<crate::management::Proposal,String>{
                        let mut survey=Population::new(0,self.atlas_seed(active),12,&[-1;144]);
                        survey.management_command(Command::Initialize{id:"founding-preview".into(),founded:false,levels:vec![1;144],locks:vec![false;144],view_only:true})?;
                        survey.install_planet_survey(terrain);
                        let area=Area{id:"startup".into(),name:"Starter district".into(),polygon:vec![[-250.,-250.],[350.,-250.],[350.,350.],[-250.,350.]]};
                        survey.management_command(Command::Found{name:"Founding survey".into(),budget,area:area.clone()})?;
                        let directive=serde_json::from_value(json!({"area":area,"family":"residential","target":12,"starter_jobs":16,"levels":1,"budget":budget,"priority":3,"reserve_service":false,"zone":[],"roads":[],"road_mode":0})).map_err(|error|error.to_string())?;
                        survey.management.as_ref().unwrap().assess(directive,12,0)
                    })();
                    match result{Ok(proposal)=>{starter_cost=proposal.cost;blockers.extend(proposal.blockers);},Err(error)=>blockers.push(error)}
                }
            }else{blockers.push("The surface survey is unavailable".into());}
        }
        json!({"position":position,"size":12,"maximum":128,"budget":budget,"buildable":buildable,"water":water,"floodplain":floodplain,"elevation_range":elevation_range,"starter_cost":starter_cost,"blockers":blockers})
    }
    fn connect(&mut self, active: &mut Population, target: &str) -> Result<(), String> {
        let tick = active.clock();
        let origin = active.management.as_ref().unwrap().id.clone();
        self.city(active, target)?;
        if self.colonies.get(&origin).map(|c| c.world) != self.colonies.get(target).map(|c| c.world)
        {
            return Err("Interplanetary settlements require orbital cargo missions".into());
        }
        if origin == target
            || self.routes.iter().any(|r| {
                (r.from == origin && r.to == target) || (r.to == origin && r.from == target)
            })
        {
            return Err("Regional corridor already exists or has identical endpoints".into());
        }
        let cost = 12_000;
        let material = 80;
        let city = active.management.as_mut().unwrap();
        if !city.fund_infrastructure(tick, cost, material, "regional corridor contractors") {
            return Err("Regional route requires 12,000 cash and 80 material units".into());
        }
        self.routes.push(Connection {
            id: self.next,
            from: origin,
            to: target.into(),
            capacity: 160,
            cost,
            finish: tick + 3600,
            complete: false,
        });
        self.next += 1;
        Ok(())
    }
    fn trade(
        &mut self,
        active: &mut Population,
        from: &str,
        to: &str,
        cargo: Cargo,
        quantity: u64,
    ) -> Result<(), String> {
        let tick = active.clock();
        let route = self
            .routes
            .iter()
            .find(|route| {
                route.complete
                    && ((route.from == from && route.to == to)
                        || (route.from == to && route.to == from))
            })
            .ok_or("Commission a regional corridor first")?;
        let occupied = self
            .deliveries
            .iter()
            .filter(|d| !d.delivered && d.route == route.id)
            .map(|d| d.quantity)
            .sum::<u64>();
        if quantity == 0 || quantity > route.capacity.saturating_sub(occupied) {
            return Err("Quantity exceeds available regional cargo capacity".into());
        }
        let route_id = route.id;
        let payment = quantity * cargo.price();
        let source = self.city(active, from)?;
        let destination = self.city(active, to)?;
        let seller = source
            .logistics
            .businesses
            .iter()
            .filter(|(_,firm)|cargo.product(firm)>=quantity)
            .min_by_key(|(&id,_)|(!source.specializations.facilities.get(&id).is_some_and(|f|f.active&&f.operation=="distribution_warehouse"),id))
            .map(|(&id, _)| id);
        if seller.is_none() && cargo.stock(source) < quantity {
            return Err("Supplier inventory is insufficient".into());
        }
        if destination.treasury.saturating_sub(destination.committed) < payment {
            return Err("Buyer has insufficient uncommitted cash".into());
        }
        let expedited=seller.is_some_and(|site|source.specializations.facilities.get(&site).is_some_and(|f|f.active&&f.operation=="distribution_warehouse"))
            || destination.specializations.facilities.values().any(|f|f.active&&f.operation=="distribution_warehouse");
        let source = self.city_mut(active, from);
        if let Some(site) = seller {
            *cargo.product_mut(source.logistics.businesses.get_mut(&site).unwrap()) -= quantity;
        } else {
            *cargo.stock_mut(source) -= quantity;
        }
        source.revision += 1;
        let buyer = self.city_mut(active, to);
        buyer.treasury -= payment;
        buyer.economy.initial_total -= payment as i64;
        buyer
            .economy
            .post(tick, "treasury", "regional trade escrow", payment);
        buyer.revision += 1;
        self.deliveries.push(Delivery {
            id: self.next,
            route: route_id,
            from: from.into(),
            to: to.into(),
            cargo,
            quantity,
            payment,
            seller,
            departure: tick,
            arrival: tick + if expedited{1500}else{1800},
            delivered: false,
        });
        self.next += 1;
        Ok(())
    }
    // Travel unlocks persist independently of pad staffing and cargo availability.
    fn check_destination(&self, city_id: &str, target: World) -> Result<(), &'static str> {
        if self.colonies.get(city_id).is_some_and(|c| !c.operating) {
            return Err("Restore the colony life-support system before launch");
        }
        if self
            .programs
            .get(city_id)
            .is_none_or(|p| p.research_ticks < 8 * 1800)
        {
            return Err("Earn 8 research points through staffed laboratories before launch");
        }
        if target != World::EarthOrbit && !self.surveyed.contains(&World::EarthOrbit) {
            return Err(
                "Complete the first Earth orbital survey before selecting another world",
            );
        }
        if target == World::Mars && !self.surveyed.contains(&World::Moon) {
            return Err("Complete the Moon survey before a Mars expedition");
        }
        if matches!(target, World::TideGarden | World::StoneRing)
            && (!self.surveyed.contains(&World::Mars)
                || self
                    .programs
                    .get(city_id)
                    .is_none_or(|p| p.research_ticks < 24 * 1800))
        {
            return Err(
                "Interstellar survey requires Mars survey data and 24 research points",
            );
        }
        Ok(())
    }

    fn launch(
        &mut self,
        active: &mut Population,
        target: World,
        payload: u64,
        cargo: Payload,
    ) -> Result<(), String> {
        let city = active.management.as_ref().unwrap();
        self.check_destination(&city.id, target)?;
        if cargo == Payload::LifeSupport && city.logistics.external_goods < payload {
            return Err("Insufficient consumer goods for life-support payload".into());
        }
        if cargo == Payload::Raw && city.logistics.raw < payload {
            return Err("Insufficient raw inputs for orbital payload".into());
        }
        if !(1..=100).contains(&payload) {
            return Err("Payload must be between 1 and 100 units".into());
        }
        let size = active.world_size();
        let tick = active.clock();
        let city_id = city.id.clone();
        let pad = active
            .space_staff()
            .into_iter()
            .find(|&(site, staff)| city.sites[site].kind == 8 && staff >= 2)
            .map(|(id, _)| id)
            .ok_or("At least two trained staff must be present at a powered launch pad")?;
        let x = (pad % size) as f64 - size as f64 / 2. + 1.;
        let z = (pad / size) as f64 - size as f64 / 2. + 1.;
        let area = Area {
            id: format!("launch-{pad}"),
            name: "Orbital assembly".into(),
            polygon: vec![
                [x * 50., z * 50.],
                [(x + 1.) * 50., z * 50.],
                [(x + 1.) * 50., (z + 1.) * 50.],
                [x * 50., (z + 1.) * 50.],
            ],
        };
        let directive=serde_json::from_value(json!({"area":area,"family":"launch","target":payload,"levels":1,"budget":25000,"priority":5,"reserve_service":false,"zone":[],"roads":[],"road_mode":0})).map_err(|e|e.to_string())?;
        let proposal = city.assess(directive, size, tick)?;
        if !proposal.blockers.is_empty() {
            return Err(proposal.blockers.join(", "));
        }
        let project = proposal
            .projects
            .first()
            .ok_or("No eligible launch project")?
            .id;
        active.approve_launch(proposal)?;
        let city = active.management.as_mut().unwrap();
        match cargo {
            Payload::LifeSupport => city.logistics.external_goods -= payload,
            Payload::Raw => city.logistics.raw -= payload,
            Payload::Material => (),
        }
        city.revision += 1;
        self.payloads.insert(self.next, cargo);
        let plan = active.management.as_ref().unwrap().plans.last().unwrap().id;
        self.missions.push(Mission {
            id: self.next,
            city: city_id,
            plan,
            project,
            target,
            payload,
            status: MissionStatus::Assembly,
            departure: None,
            arrival: None,
        });
        self.next += 1;
        Ok(())
    }
    fn research(&mut self, active: &mut Population, tick: u32) {
        let locations: Vec<_> = self
            .locations
            .iter()
            .filter_map(|l| l.city.clone())
            .collect();
        for id in locations {
            let pop = if active.management.as_ref().unwrap().id == id {
                &mut *active
            } else {
                self.offscreen.get_mut(&id).unwrap()
            };
            let staff = if self.colonies.get(&id).is_some_and(|c| !c.operating) {
                BTreeMap::new()
            } else {
                pop.space_staff()
            };
            let city = pop.management.as_mut().unwrap();
            let lab = staff
                .iter()
                .filter(|(site, _)| city.sites[**site].kind == 23)
                .map(|(_, n)| n)
                .sum::<u32>();
            let pad = staff
                .iter()
                .filter(|(site, _)| city.sites[**site].kind == 8)
                .map(|(_, n)| n)
                .sum::<u32>();
            let research_stock = if self.colonies.get(&id).is_some_and(|c| !c.operating) {
                0
            } else {
                city.specializations.facilities.values().filter(|f| f.active && matches!(f.operation.as_str(),"industrial_research"|"data_center"))
                    .map(|f| f.stock.get(&crate::specialized::Resource::Research).copied().unwrap_or(0))
                    .sum::<u64>()
            };
            if lab == 0 && pad == 0 && research_stock == 0 && !self.programs.contains_key(&id) {
                continue;
            }
            let program = self.programs.entry(id).or_default();
            program.lab_staff = lab;
            program.pad_staff = pad;
            let available = city.treasury.saturating_sub(city.committed);
            // The current technology catalogue ends at interstellar survey.
            // Stop paying for completed research until more technologies exist.
            let remaining = (24_u64 * 1800).saturating_sub(program.research_ticks) / 60;
            let funded = (u64::from(lab) + research_stock.min(8)).min(available / 5).min(remaining);
            let mut applied = funded.saturating_sub(u64::from(lab));
            for facility in city.specializations.facilities.values_mut().filter(|f| f.active && matches!(f.operation.as_str(),"industrial_research"|"data_center")) {
                if applied == 0 { break; }
                let stock = facility.stock.entry(crate::specialized::Resource::Research).or_default();
                let used = applied.min(*stock);
                *stock -= used;
                facility.consumed += used;
                applied -= used;
            }
            let cost = funded * 5;
            if funded > 0 {
                program.research_ticks += funded * 60;
                program.expenditure += cost;
                city.treasury -= cost;
                city.economy.contractors += cost;
                city.economy
                    .post(tick, "treasury", "research operations", cost);
                city.revision += 1;
            }
        }
    }
    fn advance_missions(&mut self, active: &mut Population, tick: u32) {
        let pending: Vec<_> = self
            .missions
            .iter()
            .enumerate()
            .filter(|(_, m)| matches!(m.status, MissionStatus::Assembly | MissionStatus::Flight))
            .map(|(i, m)| (i, m.clone()))
            .collect();
        for (index, mission) in pending {
            let payload = self.payloads.get(&mission.id).copied().unwrap_or_default();
            if mission.status == MissionStatus::Assembly {
                let city = self.city_mut(active, &mission.city);
                let status = city
                    .plans
                    .iter()
                    .flat_map(|p| &p.projects)
                    .find(|p| p.id == mission.project)
                    .map(|p| p.status);
                match status {
                    Some(crate::management::Status::Complete) => {
                        // The payload was part of the funded assembly stock.
                        // Reclassify it from consumed construction into orbital cargo.
                        if payload == Payload::Material {
                            city.logistics.material_consumed -= mission.payload;
                        }
                        self.missions[index].departure = Some(tick);
                        self.missions[index].arrival = Some(tick + mission.target.flight());
                        self.missions[index].status = MissionStatus::Flight;
                    }
                    Some(crate::management::Status::Cancelled) => {
                        match payload {
                            Payload::LifeSupport => {
                                city.logistics.external_goods += mission.payload
                            }
                            Payload::Raw => city.logistics.raw += mission.payload,
                            Payload::Material => (),
                        }
                        self.missions[index].status = MissionStatus::Cancelled
                    }
                    _ => (),
                }
            } else if mission.arrival.is_some_and(|t| t <= tick) {
                self.missions[index].status = MissionStatus::Delivered;
                self.surveyed.insert(mission.target);
                self.discover(mission.target,active.management.as_ref().is_some_and(|city|city.territory.is_some()));
                let target = self
                    .colonies
                    .iter()
                    .find(|(_, c)| c.world == mission.target)
                    .map(|(id, _)| id.clone());
                let target = if mission.target == World::EarthOrbit
                    && self.colonies.contains_key(&mission.city)
                {
                    self.locations[0].city.clone()
                } else {
                    target
                };
                if let Some(id) = target {
                    if payload == Payload::LifeSupport {
                        if let Some(colony) = self.colonies.get_mut(&id) {
                            colony.supply += mission.payload;
                            colony.operating = true;
                        } else {
                            self.city_mut(active, &id).logistics.external_goods += mission.payload;
                        }
                    } else {
                        let city = self.city_mut(active, &id);
                        if payload == Payload::Material {
                            city.economy.materials += mission.payload;
                        } else {
                            city.logistics.raw += mission.payload;
                        }
                        city.revision += 1;
                    }
                } else {
                    match payload {
                        Payload::Material => {
                            *self.orbital_stock.entry(mission.target).or_default() +=
                                mission.payload
                        }
                        Payload::LifeSupport => {
                            *self.orbital_support.entry(mission.target).or_default() +=
                                mission.payload
                        }
                        Payload::Raw => {
                            *self.orbital_raw.entry(mission.target).or_default() += mission.payload
                        }
                    }
                }
            }
        }
    }
    fn license(&mut self, active: &mut Population, world: World) -> Result<(), String> {
        if !matches!(world, World::TideGarden | World::StoneRing)
            || !self.surveyed.contains(&world)
            || self.licenses.contains(&world)
        {
            return Err("Select a surveyed native polity without a settlement agreement".into());
        }
        let tick = active.clock();
        let city = active.management.as_mut().unwrap();
        let fee = 20000;
        if city.treasury.saturating_sub(city.committed) < fee {
            return Err("Insufficient diplomatic budget".into());
        }
        city.treasury -= fee;
        city.economy.initial_total -= fee as i64;
        city.economy
            .post(tick, "treasury", "native polity settlement license", fee);
        city.revision += 1;
        self.diplomatic_funds += fee;
        self.licenses.insert(world);
        Ok(())
    }
    fn colony_services(&mut self, active: &mut Population, tick: u32) {
        for (id, colony) in &mut self.colonies {
            let pop = if active.management.as_ref().unwrap().id == *id {
                &mut *active
            } else {
                self.offscreen.get_mut(id).unwrap()
            };
            if colony.operating {
                colony.recycler_ticks += u64::from(pop.recycler_staff()) * 60;
            }
            if !tick.is_multiple_of(3600) {
                continue;
            }
            let city = pop.management.as_ref().unwrap();
            let people = pop.resident_count() as u64;
            let demand = people.div_ceil(colony.species.supported_per_unit());
            let recycled = (colony.recycler_ticks / 1800) * colony.species.recycle_factor();
            colony.recycler_ticks %= 1800;
            colony.supply += recycled;
            colony.recycled += recycled;
            let served = demand.min(colony.supply);
            colony.supply -= served;
            colony.consumed += served;
            let power = city.utilities.power.demand == 0
                || city.utilities.power.delivered * 100
                    >= city.utilities.power.demand
                        * if colony.species == Species::Kharuun {
                            100
                        } else {
                            90
                        };
            let water = city.utilities.water.demand == 0
                || city.utilities.water.delivered * 100
                    >= city.utilities.water.demand
                        * if colony.species == Species::Nymari {
                            100
                        } else {
                            90
                        };
            colony.operating = served == demand && colony.supply >= demand && power && water;
            let deficit = demand.saturating_sub(served) + demand.saturating_sub(colony.supply);
            let city = pop.management.as_mut().unwrap();
            if city.events.life_support(tick, deficit) {
                city.revision += 1;
            }
        }
    }
    pub fn command(
        &mut self,
        slot: &mut Option<Population>,
        command: RegionalCommand,
    ) -> Result<Value, String> {
        match command {
            RegionalCommand::State => (),
            RegionalCommand::StationDeck { request, deck } => {
                let active=slot.as_mut().unwrap();
                let id=&active.management.as_ref().unwrap().id;
                let flight=self.colonies.get(id).map_or(World::EarthOrbit,|c|c.world).flight();
                let before=[self.orbital_stock.get(&World::EarthOrbit).copied().unwrap_or_default(),
                    self.orbital_support.get(&World::EarthOrbit).copied().unwrap_or_default()];
                let research=self.programs.get(id).map_or(0,|p|p.research_ticks);
                let city_id=id.clone();
                let mut exchange=crate::station::operations::Exchange {orbital:before, research_ticks:research,flight};
                let result=self.station.command(active,request,&mut exchange,deck);
                if result.is_ok() {
                    if exchange.orbital[0]!=before[0] {self.orbital_stock.insert(World::EarthOrbit,exchange.orbital[0]);}
                    if exchange.orbital[1]!=before[1] {self.orbital_support.insert(World::EarthOrbit,exchange.orbital[1]);}
                    if exchange.research_ticks!=research {self.programs.entry(city_id).or_default().research_ticks=exchange.research_ticks;}
                }
                return result;
            }
            RegionalCommand::SurfaceTile {body,face,depth,x,y} => {
                return crate::universe::tile(self.atlas_seed(slot.as_ref().unwrap()), &body, face, depth,x,y);
            }
            RegionalCommand::Footprints {detail} => {
                let active = slot.as_ref().unwrap();
                let mut reports = Vec::new();
                let mut previews = BTreeMap::new();
                for (index, location) in self.locations.iter().enumerate() {
                    if location.city.is_some() || self.world_locations.contains_key(&location.id) { continue; }
                    let seed = self.atlas_seed(active).wrapping_add(index as u32 * 104729);
                    let terrain = self.atlas_home(active).management.as_ref().unwrap().terrain.as_ref()
                        .map(|_| crate::terrain::Terrain::generate(active.world_size(), seed));
                    previews.insert(&location.id, json!({"seed":seed,"survey":crate::nature::survey(terrain.as_ref())}));
                }
                for pop in std::iter::once(active).chain(self.offscreen.values()) {
                    let city = pop.management.as_ref().ok_or("Missing city")?;
                    let size = pop.world_size();
                    let side = if detail.as_ref() == Some(&city.id) { size } else { size.min(32) };
                    let mut cells = vec![0u32; side * side];
                    let bin = |i: usize| (i / size * side / size) * side + i % size * side / size;
                    // Bits 0..9 encode terrain, 10..17 building kind, 18..25 levels,
                    // 26..27 pending work. Keep the tallest parcel in each bin.
                    for (i, site) in city.sites.iter().enumerate() {
                        let cell = &mut cells[bin(i)];
                        let levels = if site.building.is_some() && site.kind >= 0 {
                            u32::from(site.levels)
                        } else {
                            0
                        };
                        if levels < (*cell >> 18) & 255 {
                            continue;
                        }
                        let ground = city.terrain.as_ref().and_then(|t| t.cells.get(i))
                            .map_or(2, |c| u32::from(c.elevation) | (u32::from(c.water) << 8)
                                | (u32::from(c.protected) << 9) | (u32::from(c.floodplain) << 28));
                        *cell = ground | ((site.kind.max(0) as u32) << 10) | (levels << 18);
                    }
                    for project in city.plans.iter().flat_map(|plan| &plan.projects) {
                        use crate::management::Status;
                        let status = match project.status {
                            Status::Queued => 1,
                            Status::Building => 2,
                            Status::Blocked => 3,
                            _ => continue,
                        };
                        if let Some(i) = project.site.filter(|&i| i < city.sites.len()) {
                            let cell = &mut cells[bin(i)];
                            *cell = (*cell).max((*cell & !(3 << 26)) | (status << 26));
                        }
                    }
                    let mut roads = Vec::new();
                    let mut clearances = Vec::new();
                    let mut grid = Vec::new();
                    let streetscape = city.streetscape_report();
                    let mut road_finishes = Vec::new();
                    for &id in &city.serviced {
                        if let Some(profile) = city.terrain.as_ref().and_then(|t| t.roads.get(id)) {
                            roads.push(profile.points);
                            clearances.push(profile.clearance);
                            road_finishes.push(streetscape.roads.get(&id).copied().unwrap_or(0));
                        } else if id < crate::plan::segments(size) {
                            grid.push(id);
                        }
                    }
                    if let Some(terrain) = &city.terrain {
                        for (index, corridor) in terrain.corridors.iter().enumerate() {
                            roads.push(corridor.profile.points);
                            clearances.push(corridor.profile.clearance);
                            road_finishes.push(streetscape.corridors.get(index).copied().unwrap_or(0));
                        }
                    }
                    for street in city.urban.streets.iter().filter(|s| s.commissioned) {
                        clearances.push(f32::from(street.clearance));
                        roads.push(street.points.map(|p| p.map(|n| n as f32)));
                        road_finishes.push(streetscape.roads.get(&street.id).copied().unwrap_or(0));
                    }
                    let yaw: BTreeMap<_, _> = city.urban.parcels.iter()
                        .filter(|(id, _)| city.sites.get(**id).is_some_and(|s| s.building.is_some()))
                        .map(|(id, p)| (*id, p.yaw)).collect();
                    reports.push(json!({
                        "id":city.id, "side":side, "cells":cells, "grid":grid, "roads":roads,
                        "waterway":city.terrain.as_ref().map(|t| &t.waterway),
                        "flooded":city.terrain.as_ref().map(|t| &t.flooded),
                        "clearances":clearances, "clearance":city.natural_clearance(), "survey":crate::nature::survey(city.terrain.as_ref()),
                        "previews":if city.id == active.management.as_ref().unwrap().id {Some(&previews)} else {None},
                        "yaw":yaw, "surveyed":city.terrain.is_some(), "greenfield":city.greenfield,
                        "streetscape":streetscape, "road_finishes":road_finishes
                    }));
                }
                return Ok(Value::Array(reports));
            }
            RegionalCommand::Dispatch { fleet, sector, orders } => {
                let active = slot.as_ref().unwrap();
                self.frontier.dispatch(self.atlas_seed(active), active.clock(), fleet, sector, orders)?;
            }
            RegionalCommand::Atlas { sector } => {
                return crate::universe::atlas(self.atlas_seed(slot.as_ref().unwrap()), sector);
            }
            RegionalCommand::Surface { body, resolution } => {
                return crate::universe::surface(self.atlas_seed(slot.as_ref().unwrap()), &body, resolution);
            }
            RegionalCommand::Launch {
                target,
                payload,
                cargo,
            } => self.launch(slot.as_mut().unwrap(), target, payload, cargo)?,
            RegionalCommand::License { world } => self.license(slot.as_mut().unwrap(), world)?,
            RegionalCommand::Found {
                location,
                name,
                budget,
                species,
            } => self.found(slot.as_mut().unwrap(), &location, name, budget, species, false)?,
            RegionalCommand::FoundAt {body,position,name,budget,species}=>self.found_at(slot.as_mut().unwrap(),body,position,name,budget,species)?,
            RegionalCommand::FoundingPreview{body,position,budget}=>return Ok(self.founding_preview(slot.as_ref().unwrap(),&body,position,budget)),
            RegionalCommand::AutoTerritory{city,enabled}=>{
                let target=self.city_mut(slot.as_mut().unwrap(),&city);
                let territory=target.territory.as_mut().ok_or("Found a territorial city first")?;
                territory.auto=enabled;target.revision+=1;
            }
            RegionalCommand::MigrateTerritories=>self.migrate_territories(slot.as_mut().unwrap()),
            RegionalCommand::AutoStates { offset } => {
                let cities: Vec<_> = self.offscreen.values().filter_map(|p| p.management.as_ref())
                    .filter(|city| city.territory.as_ref().is_some_and(|t| t.auto)).collect();
                if cities.is_empty() { return Ok(json!([])); }
                let start = offset % cities.len();
                return Ok(json!((0..cities.len().min(2)).map(|index| cities[(start + index) % cities.len()].ui_state()).collect::<Vec<_>>()));
            }
            RegionalCommand::ManageCity{city,action}=>{
                if !matches!(&*action,Command::Assess{..}|Command::Approve{..}|Command::Policy{..}|Command::Prioritize{..}){return Err("Unsupported offscreen development action".into());}
                let population=self.offscreen.get_mut(&city).ok_or("Choose an offscreen city")?;
                if !population.management.as_ref().and_then(|c|c.territory.as_ref()).is_some_and(|t|t.auto){return Err("Auto Play is disabled for this settlement".into());}
                return population.management_command_with_view(*action,true);
            }
            RegionalCommand::Connect { city } => self.connect(slot.as_mut().unwrap(), &city)?,
            RegionalCommand::Trade {
                from,
                to,
                cargo,
                quantity,
            } => self.trade(slot.as_mut().unwrap(), &from, &to, cargo, quantity)?,
            RegionalCommand::Switch { city } => {
                let active = slot.as_ref().unwrap();
                let old_id = active.management.as_ref().unwrap().id.clone();
                if city != old_id {
                    let next = self.offscreen.remove(&city).ok_or("Unknown settlement")?;
                    let old = slot.replace(next).unwrap();
                    self.offscreen.insert(old_id, old);
                }
                let next = slot.as_ref().unwrap();
                return Ok(
                    json!({"campaign":self.view(next),"city":next.management.as_ref().unwrap().ui_state(),"seed":next.world_seed()}),
                );
            }
        }
        Ok(self.view(slot.as_ref().unwrap()))
    }
    pub fn advance(&mut self, active: &mut Population) {
        let tick = active.clock();
        if self.frontier.due(tick) {
            self.frontier.advance(self.atlas_seed(active), tick);
        }
        let mut expanded=Vec::new();
        for (id, population) in &mut self.offscreen {
            let (cap, operational) = self
                .colonies
                .get(id)
                .map_or((100_000, true), |c| (c.migration_cap(), c.operating));
            population.step_with_habitat([0., 0., 0., 0.], cap, operational);
            if tick.is_multiple_of(3600) {
                let city=population.management.as_ref().unwrap();
                let pending=city.plans.iter().flat_map(|plan|&plan.projects).any(|project|!matches!(project.status,crate::management::Status::Complete|crate::management::Status::Cancelled));
                if !pending&&city.territory.as_ref().is_some_and(|t|t.auto) {
                    let old=population.world_size();
                    if let Some(reservation)=city.territory_progress.pending.clone() {
                        if population.commission_territory(reservation.id).is_ok(){expanded.push((id.clone(),old,population.world_size()));}
                    } else if let Some(quote)=crate::territory::assessment(city,old).filter(|q|q.land_pressure&&q.blockers.is_empty()) {
                        if population.expand_territory(quote.revision,quote.target).is_ok(){expanded.push((id.clone(),old,quote.target));}
                    }
                }
            }
        }
        for (id,old,new) in expanded {self.remap_delivery_sites(&id,old,new);}
        if tick.is_multiple_of(60) {
            self.research(active, tick);
            self.colony_services(active, tick);
            self.station.advance_operations(tick,self.atlas_seed(active));
        }
        if !self.missions.is_empty() && tick.is_multiple_of(60) {
            self.advance_missions(active, tick);
        }
        if tick.is_multiple_of(60) && self.routes.iter().any(|r| !r.complete && r.finish <= tick) {
            let ready: BTreeSet<_> = std::iter::once(&*active)
                .chain(self.offscreen.values())
                .filter_map(|p| p.management.as_ref())
                .filter(|c| !c.greenfield || !c.serviced.is_empty())
                .map(|c| c.id.clone())
                .collect();
            for route in &mut self.routes {
                if !route.complete
                    && route.finish <= tick
                    && ready.contains(&route.from)
                    && ready.contains(&route.to)
                {
                    route.complete = true;
                }
            }
        }
        let arrivals: Vec<_> = self
            .deliveries
            .iter()
            .enumerate()
            .filter(|(_, d)| !d.delivered && d.arrival <= tick)
            .map(|(index, d)| (index, d.clone()))
            .collect();
        for (index, delivery) in arrivals {
            let source = self.city_mut(active, &delivery.from);
            let recipient = if let Some(site) = delivery.seller {
                if let Some(firm) = source.logistics.businesses.get_mut(&site) {
                    firm.balance += delivery.payment;
                    source.economy.cash_feedback.record(tick, site, crate::cash_feedback::CashKind::Received, delivery.payment);
                    format!("business/{site}")
                } else {
                    source.treasury += delivery.payment;
                    "treasury".into()
                }
            } else {
                source.treasury += delivery.payment;
                "treasury".into()
            };
            source.economy.initial_total += delivery.payment as i64;
            source.economy.post(
                tick,
                "regional trade escrow",
                &recipient,
                delivery.payment,
            );
            if let Some(site)=delivery.seller {
                if let Some(f)=source.specializations.facilities.get_mut(&site).filter(|f|matches!(f.operation.as_str(),"trading_warehouse"|"distribution_warehouse")){f.delivered+=delivery.quantity;}
            }
            source.revision += 1;
            let target = self.city_mut(active, &delivery.to);
            let warehouse=target.specializations.facilities.iter().find_map(|(&site,f)|(f.active&&f.operation=="distribution_warehouse"&&target.logistics.businesses.contains_key(&site)).then_some(site));
            if let Some(site)=warehouse{
                *delivery.cargo.product_mut(target.logistics.businesses.get_mut(&site).unwrap())+=delivery.quantity;
                target.specializations.facilities.get_mut(&site).unwrap().received+=delivery.quantity;
            }else{
                *delivery.cargo.stock_mut(target) += delivery.quantity;
            }
            target.revision += 1;
            self.deliveries[index].delivered = true;
        }
    }
    pub fn validate(&self, active: &Population) -> bool {
        if self.frontier.started() && !self.frontier.valid(self.atlas_seed(active), active.clock()) {
            return false;
        }
        let Some(city) = active.management.as_ref() else {
            return false;
        };
        if !city.founded {return self.locations.is_empty()&&self.offscreen.is_empty()&&self.routes.is_empty()&&self.deliveries.is_empty()&&self.missions.is_empty();}
        let ids: BTreeSet<_> = self
            .locations
            .iter()
            .filter_map(|l| l.city.as_deref())
            .collect();
        ids.len() == self.offscreen.len() + 1
            && ids.contains(city.id.as_str())
            && !self.offscreen.contains_key(&city.id)
            && self.offscreen.iter().all(|(id, p)| {
                ids.contains(id.as_str())
                    && p.clock() == active.clock()
                    && p.matches(p.world_size(), p.resident_count())
                    && p.management.as_ref().is_some_and(|c| c.id == *id)
            })
            && self.routes.iter().all(|r| {
                r.from != r.to
                    && ids.contains(r.from.as_str())
                    && ids.contains(r.to.as_str())
                    && r.capacity > 0
            })
            && self.deliveries.iter().all(|d| {
                ids.contains(d.from.as_str())
                    && ids.contains(d.to.as_str())
                    && self.routes.iter().any(|r| r.id == d.route)
                    && d.arrival >= d.departure
            })
            && self.missions.iter().all(|m| {
                ids.contains(m.city.as_str())
                    && self.population(active, &m.city).is_ok_and(|p| {
                        p.management
                            .as_ref()
                            .unwrap()
                            .plans
                            .iter()
                            .flat_map(|plan| &plan.projects)
                            .any(|project| project.id == m.project)
                    })
            })
            && self.colonies.iter().all(|(id, colony)| {
                ids.contains(id.as_str())
                    && self
                        .locations
                        .iter()
                        .find(|l| l.city.as_ref() == Some(id))
                        .is_some_and(|l| self.world_locations.get(&l.id) == Some(&colony.world))
            })
    }
    pub(crate) fn remap_delivery_sites(&mut self,id:&str,old:usize,new:usize){
        if let Ok(map)=crate::territory::ResizeMap::new(old,new){for delivery in self.deliveries.iter_mut().filter(|d|d.from==id){map.site_opt(&mut delivery.seller);}}
    }
}


#[cfg(test)]
mod distribution_tests {
    use super::*;
    use crate::specialized::tests::city_with_designs;

    #[test]
    fn distribution_warehouses_export_and_receive_actual_regional_stock() {
        let size=12;
        let build=|id:&str| {
            let mut city=city_with_designs(&[(30,157,10)]);
            city.id=id.into();
            city.sites[28].kind=0;city.sites[28].levels=2;city.sites[28].building=Some(format!("{id}/home"));
            city.solve_utilities(size,false);
            let net=city.surface_network(size);
            city.update_specialty_availability(size,&net,&vec![4;size*size],0);
            assert!(city.specializations.facilities[&30].active);
            let kinds:Vec<_>=city.sites.iter().map(|site|site.kind).collect();
            let mut pop=Population::new(8,1842,size,&kinds);
            pop.management=Some(city);
            pop
        };
        let mut source=build("warehouse-origin");
        let target=build("warehouse-destination");
        let before_source=source.management.as_ref().unwrap().logistics.businesses[&30].material;
        let before_target=target.management.as_ref().unwrap().logistics.businesses[&30].material;
        let mut campaign=Campaign::new(&source).unwrap();
        campaign.locations[1].city=Some("warehouse-destination".into());
        campaign.offscreen.insert("warehouse-destination".into(),target);
        campaign.routes.push(Connection{id:1,from:"warehouse-origin".into(),to:"warehouse-destination".into(),capacity:160,cost:12000,finish:0,complete:true});
        campaign.trade(&mut source,"warehouse-origin","warehouse-destination",Cargo::Material,10).unwrap();
        assert_eq!(campaign.deliveries[0].arrival,1500);
        assert_eq!(source.management.as_ref().unwrap().logistics.businesses[&30].material,before_source-10);
        for _ in 0..1500{
            source.step_motion([44.,44.,700.,700.]);
            campaign.advance(&mut source);
        }
        assert!(campaign.deliveries[0].delivered);
        let target=campaign.offscreen["warehouse-destination"].management.as_ref().unwrap();
        assert!(target.logistics.businesses[&30].material>=before_target+10);
        assert_eq!(target.specializations.facilities[&30].received,10);
        assert_eq!(source.management.as_ref().unwrap().specializations.facilities[&30].delivered,10);
    }
}
