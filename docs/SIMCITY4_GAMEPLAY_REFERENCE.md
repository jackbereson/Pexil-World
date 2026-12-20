# Pexil World · City Simulation Design Reference from SimCity 4

**Design research | SimCity 4 Deluxe / Rush Hour | December 20, 2026**

Related project documents: [City Master Plan](CITY_MASTER_PLAN.md), [Neon Bay](NEON_BAY_PLAN.md), [100 Architecture Concepts](KIENTRUC_100.md), [Road Editor V2](ROAD_EDITOR_V2.md), [Planetary 4X](PLANETARY_4X.md), and [City Simulation Implementation Plan](CITY_SIMULATION_IMPLEMENTATION_PLAN.md).

**Pexil interaction direction.** The player navigates one continuous map, selects geographic areas or corridors, sets development objectives, reviews generated proposals, approves implementation, and monitors actual effects on citizens. The detailed systems below power automatic planning, construction, businesses, households, and services, with map-level summaries and optional individual inspection. See the [revised map-based implementation plan](CITY_SIMULATION_IMPLEMENTATION_PLAN.md) for the player workflow, spatial plan schema, execution process, and milestones.

## 1. Scope and sources

| Source | Material studied |
|---|---|
| **[P]** Greg Kramer, [Prima's Official Strategy Guide, Deluxe Edition](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide) ([PDF](https://archive.org/download/SimCity_4_Rush_Hour_Prima_Official_eGuide/SimCity_4_Rush_Hour_Prima_Official_eGuide.pdf), [page-indexed edition](https://sim.mastrosim.one/SimCity_4_Rush_Hour_Prima_Official_eGuide_edit-v2.pdf)) | 481 PDF pages and 37 chapters, including the city life cycle, RCI, lot development, finances, public services, regions, and Rush Hour changes. Chapter numbers are used in references. |
| **[A]** [SimCity 4 Engine Atlas](https://simcity4-dev.neocities.org/) | Analysis of the Windows 1.1.641 executable, tuning data, and experiments. Relevant pages cover the [simulation](https://simcity4-dev.neocities.org/re/simulation), [city](https://simcity4-dev.neocities.org/re/city), [regions](https://simcity4-dev.neocities.org/re/region), [terrain](https://simcity4-dev.neocities.org/re/terrain), and [configuration properties](https://simcity4-dev.neocities.org/re/properties). |
| **[O]** [OpenSC4 (Rust)](https://github.com/tloriato/OpenSC4) | The publicly indexed README reports 27 simulation systems integrated as a plugin and compared with the original game. The repository currently returns a not-found error, leaving its individual specifications, source code, and test cases unavailable for examination. Other OpenSC4 projects using Godot are separate projects. |

**SC4** denotes findings from the cited research. **Pexil** denotes proposed design rules and independently specified formulas for this project's architecture. Pexil's numerical examples are starting points for simulation and balancing. Atlas claims depend on its reported code analysis and experiments. Complete original-game constants, building datasets, undocumented algorithms, and all version-dependent behavior remain outside the verified evidence.

Rush Hour modifies growth stages, transport, difficulty, and rewards. Where Prima's base-game chapters disagree with the expansion, use Part 8 (chapters 31–37). Traffic mods and expansion mods have their own tuning.

## 2. Gameplay loop and feedback cycles

Players shape the city through land use, infrastructure, public investment, and fiscal decisions. Households and businesses respond to costs, opportunities, and living conditions.

```mermaid
flowchart TD
  Z[Land use and transportation] --> A[Access and public services]
  A --> O[Households and businesses move in]
  O --> J[Jobs, consumption and taxes]
  J --> B[Budget and investment]
  B --> A
  O --> L[Pressure on utilities, roads and land]
  L --> Q[Living costs, pollution and travel time]
  Q --> D[Demand and relocation decisions]
  D --> O
  B --> G[Maintenance and upgrades]
  G --> L
```

| Feedback cycle | Growth driver | Balancing pressure |
|---|---|---|
| Population and jobs | Households provide workers and customers | Housing shortages, job mismatch, rent, commuting |
| Taxes and investment | Economic activity finances infrastructure | Fixed expenses, debt, maintenance, tax sensitivity |
| Services and skills | Education and healthcare change the economy over time | Capacity, funding, unequal access |
| Land development | Infrastructure and demand make projects viable | Expensive land, scarce space, congestion, displacement |
| Transport and commerce | Successful trips connect markets | Congestion, shipping expenses, delayed deliveries |
| Regional economy | Specialization and shared capacity | Dependence on routes and partners |

SC4 provides terrain preparation, city management, and citizen/vehicle observation or control. Most economic management happens in the mayoral mode. [P, chapters 5, 33 and 36](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide).

Pexil supports a map-driven planning experience with a shared city model. The player establishes area and citywide objectives, authorizes generated plans and observes citizen responses. Creative construction and individual citizen inspection can use the same state.

## 3. Simulation data and time

### 3.1. Entities and units

| Entity | Proposed Pexil data |
|---|---|
| Land cell | Elevation, terrain type, infrastructure layers, flood risk, zoning rights |
| Lot | Stable ID, designated use, area, height limit, entrance locations |
| Building | Function, age, condition, floor area, housing/job capacity, utility requirements, rent |
| Household | Members, income, money, home, expenses, relocation preferences |
| Person | Age, health, skills, education/work, schedule, location, trip |
| Business | Staff by position, wages, inventory, input requirements, cash, customers |
| Public facility | Capacity, personnel, funding, operating state, service catchment |
| Network | Nodes, edges, directions, capacity, cost, state, version |
| City/region | Treasury, taxes, policies, contracts, statistics, output, unmet demand |

SC4 uses layered simulation grids, configuration data, and lot states. Its central clock notifies simulators at scheduled periods, while expensive passes are distributed across multiple steps. Original data specifies minimum day durations of 2 s, 1 s, and 0.05 s for its three speeds. [A, simulation clock](https://simcity4-dev.neocities.org/re/simulation).

### 3.2. Proposed Pexil schedule

| Simulation interval | Responsibility |
|---|---|
| Existing traffic tick | Journeys, signals, queues, boarding, alighting, dispatch |
| Game hour | Work shifts, school hours, shop activity, electricity use, orders, service trips |
| Day | Wages for work performed, consumption, stock balances, job/home searches, waste, network capacity |
| Week | New projects, relocation review, labor market matching, replenishment |
| Month | Budget close, taxes, policies, wear, health, skills, project approvals |
| Year | Age structure, long-term investment, annual reports and urban expansion |

A period closes after its required work completes. Simulators reading the same period should consume consistent snapshots so results are independent of machine speed. Fast-forward preserves chronological event order. Persist the calendar, upcoming events, RNG state, and network version.

### 3.3. Formula notation

- `clamp(x,a,b)` bounds x within [a,b]. `sat(x) = clamp(x,0,1)`.
- `curve(x, points)` linearly interpolates declared configuration points.
- `safe_div(x,y)` returns zero for a zero denominator unless a meaningful special state exists, such as unreachable travel time.
- `ema(old,target,k) = old + k × (target-old)`. The response coefficient k depends on the update interval.
- `C` denotes capacity, `D` demand, `Q` quantity served, and `N` people. Fractions range from 0 to 1 and percentages from 0 to 100.

### 3.4. Quantitative SC4 findings

| System | Relationship | Evidence |
|---|---|---|
| Demand | Supply and demand changes propagate between nodes through edge coefficients. The initial gap is `clamp(D-S,min,max)`, followed by modifiers and a cap. | [A, demand](https://simcity4-dev.neocities.org/re/simulation) |
| Demand cap | Available positive demand falls with the share of the cap already used. A cap of 20,000 with 10,000 used permits at most +500 out of +1,000. | [P, pp. 69–70](https://sim.mastrosim.one/SimCity_4_Rush_Hour_Prima_Official_eGuide_edit-v2.pdf#page=74) |
| Employment | Approximately half the residential population constitutes the workforce. Employer types require different household-income mixes. | [P, p. 65](https://sim.mastrosim.one/SimCity_4_Rush_Hour_Prima_Official_eGuide_edit-v2.pdf#page=70) |
| Occupancy | Eligible residential capacity × `clamp(desirability/100,0,1)` at the grid level. | [A, residential](https://simcity4-dev.neocities.org/re/simulation) |
| Land value | Waterfront influence falls linearly with distance within its range. Total value includes developer desirability effects. | [A, land value](https://simcity4-dev.neocities.org/re/simulation) |
| Monthly tax | Assessed value × multiplier × annual tax rate (%) / 1,200. | [A, city and simulators](https://simcity4-dev.neocities.org/re/city) |
| Loan payment | Monthly annuity `P*i/(1-(1+i)^(-n))`, with annual interest 8.5%, i = 0.085/12 and n = 120 months. | [A, treasury and bonds](https://simcity4-dev.neocities.org/re/city) |
| Transport | Speed falls with congestion. Pathfinding uses weighted-heuristic A*. | [P, pp. 248–249](https://sim.mastrosim.one/SimCity_4_Rush_Hour_Prima_Official_eGuide_edit-v2.pdf#page=253), [A, traffic](https://simcity4-dev.neocities.org/re/simulation) |
| Electricity and water | Sources in a connected component contribute capacity. Age and funding efficiency affect output. | [A, power/water](https://simcity4-dev.neocities.org/re/simulation) |
| Education and healthcare | Service effectiveness includes `min(1,effective_capacity/covered_population)`. Education and health change over time. | [A, schools/hospitals](https://simcity4-dev.neocities.org/re/simulation) |
| Pollution | A source's intensity interpolates from its center value to its edge value within a radius. | [A, pollution](https://simcity4-dev.neocities.org/re/simulation) |
| Policies | Multiplicative effects combine as products and additive effects are summed. | [A, ordinances](https://simcity4-dev.neocities.org/re/simulation) |
| Regional extrapolation | An inactive city's projected growth allowance is roughly 10%, subject to additional conditions for small populations. | [P, pp. 310–311](https://sim.mastrosim.one/SimCity_4_Rush_Hour_Prima_Official_eGuide_edit-v2.pdf#page=315), [A, region](https://simcity4-dev.neocities.org/re/region) |

**Demand node.** Atlas reports edges that drive demand from supply, contribute supply, propagate demand, aggregate groups, and limit demand. A node has demand D, supply S, bounds L/U, and combined modifier m.

```text
G = clamp(D - S, L, U)
V = clamp(G + min(m × U, m × D), L, U)
display_target = max(L, min(V, U × (1 - cap_fraction)))
```

The cap fraction comes from a cap-related node. Atlas verified the target values of inspected nodes, while the conditions enabling smoothing remain uncertain. Residential capacity and actual population can differ. [A, demand](https://simcity4-dev.neocities.org/re/simulation).

A 10,000-unit SC4 loan under the parameters above yields a monthly payment of approximately 124. Pexil may choose different terms while accounting for outstanding principal and interest.

Prima reports Easy/Medium/Hard growth-threshold multipliers of 0.83/0.91/1.00 and tax-income multipliers of 1.2/1.1/1.0. Atlas confirms a 9% starting tax rate in build 1.1.641. [P, pp. 368–369](https://sim.mastrosim.one/SimCity_4_Rush_Hour_Prima_Official_eGuide_edit-v2.pdf#page=373), [A, budget](https://simcity4-dev.neocities.org/re/city).

## 4. RCI and market equilibrium

### 4.1. Developer categories

SC4 distinguishes 12 economic groups by function and wealth. Their characteristics influence building types, work, taxes, and the suitability of locations.

| Group | Role |
|---|---|
| R$ / R$$ / R$$$ | Three residential wealth levels |
| Cs$ / Cs$$ / Cs$$$ | Retail and services at different wealth levels |
| Co$$ / Co$$$ | Office and professional employment |
| I-A / I-D / I-M / I-HT | Agriculture, dirty industry, manufacturing, high-tech |

[P, chapters 7–9](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide), [A, tax groups](https://simcity4-dev.neocities.org/re/city).

Pexil should retain R–C–I as an overview and model finer categories such as housing affordability, retail/services, offices, education, logistics, manufacturing, research, and agriculture. Household income and skills can change continuously. Income bands are a reporting dimension.

### 4.2. Two-sided demand

SC4 models supply-demand relationships linking employment and residential populations. Prima explains how the labor market changes with population composition. The aggregate RCI indicator can conceal shortages in individual categories.

Pexil's proposed market model uses actual quantities with explicit units.

```text
workers_available[skill] = count(working_age && willing && skill_match)
job_gap[skill] = positions_open[skill] - workers_unassigned[skill]
housing_gap[band] = households_seeking[band] - affordable_vacancies[band]
goods_gap[sector] = local_orders + export_orders - reachable_supply
```

Affordable vacancies must satisfy cost, dwelling type, utility, and accessibility requirements. A household may contain several workers and normally occupies one dwelling. Every job position can have one active reservation when matched.

Translate the market gaps into a readable demand indicator.

```text
raw_pressure[k] = (demand[k] - accessible_supply[k]) / max(scale[k], 1)
RCI[k] = 100 × clamp(raw_pressure[k] + sentiment[k], -1, 1)
```

Sentiment smooths short-term changes and reflects the business environment. For example, 130 households seeking 100 suitable homes with a scale of 60 yield +50 with zero sentiment. Adding 30 suitable homes removes that pressure if other variables remain constant.

### 4.3. Demand caps and growth capacity

SC4 limits growth by developer category and can raise those limits through appropriate buildings or connections. Office and industrial growth are influenced by regional connections, ports, and airports. [P, chapter 8](https://sim.mastrosim.one/SimCity_4_Rush_Hour_Prima_Official_eGuide_edit-v2.pdf#page=74), [A](https://simcity4-dev.neocities.org/re/simulation).

Use physically and economically meaningful constraints in Pexil.

```text
expansion_capacity = min(
  affordable_buildable_units,
  spare_power / power_per_unit,
  spare_water / water_per_unit,
  additional_reachable_jobs / workers_per_household
)
permits_this_period = min(requested_units, expansion_capacity, construction_capacity)
```

Convert every term to the same unit, such as dwellings or projects, and bound spare capacity at zero. Exclude unused resources from the minimum. Expose the limiting reason, for example a 200 kW deficit or 80 missing accessible job positions. For businesses, substitute labor, inputs, and customer demand. Amenities, stations, and schools raise growth capacity through their actual effects.

### 4.4. Tax response

```text
tax_pressure[k] = ema(previous, current_tax[k] - target_tax[k], 0.25)
investment_score[k] += -sensitivity[k] × tax_pressure[k]
```

SC4 uses a neutral tax rate related to population and a delayed demand penalty for increased rates. Atlas reports a default tax-penalty period of approximately 90 simulated days. [P, chapters 8 and 13](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide), [A](https://simcity4-dev.neocities.org/re/simulation).

Pexil applies fiscal changes through the scheduled decisions of households and businesses.

## 5. Zoning, lots and building development

SC4 allows zoned land to develop based on demand, desirability, stage, and construction conditions. Residential and commercial development have eight stages, while the principal industrial categories have three. Rush Hour lowers some growth thresholds for lower-wealth building types. [P, chapters 9–11 and 31](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide).

| Pexil action | Result |
|---|---|
| Issue an area land-use directive | Set eligible uses, density targets and floor-area limits |
| Approve a generated parcel plan | Create suitable areas, frontages, and access through automatic planning |
| Approve a facility plan or designate a strategic site | Commit public budget, land, and construction capacity |
| Zone private development | Investors evaluate economically viable projects |
| Rezone | Review occupants, complete relocation and change use |
| Extend or redevelop | Increase usable space subject to structure, utilities, and finance |
| Demolish | Spend labor and money, generate waste, resolve existing contracts |
| Lock or protect | Preserve buildings and regulate neighboring growth |

Following approval of an area directive, the automatic planning and project execution systems carry out these steps.

1. Find sites eligible by geometry, zoning, access, and service availability.
2. Select a demanded use and an eligible building model from [100 Architecture Concepts](KIENTRUC_100.md).
3. Estimate revenue, construction capital, and payback.
4. Reserve the site, capital, and crew, then acquire material and advance construction by day.
5. Commission the building and add usable capacity to the market.
6. Hire workers or lease units and update occupancy, revenue, and trips.
7. Maintain, re-let, upgrade, repurpose, or vacate as conditions change.

```text
floor_area = lot_area × floor_area_ratio
residential_units = floor(usable_residential_area / mean_unit_area)
job_slots = floor(usable_job_area / area_per_job)
expected_profit = discounted_net_cashflow - build_cost - land_cost
project_score = expected_profit / max(capital_required, 1)
                + w_access × access_score - w_risk × hazard_risk
```

Derive capacity from building data and space standards. A building with 1,200 m² of usable space at 60 m² per dwelling provides 20 units. Twelve occupied units imply 60% occupancy. Public projects can be evaluated by service benefits as well as costs.

### Building conditions and relocation

Atlas reports that SC4 checks power, water, commute feasibility, and desirability before abandoning lots. The development system handles reoccupation. [A, lot upkeep](https://simcity4-dev.neocities.org/re/simulation).

Track problem duration for each Pexil household and business.

```text
unserved_days[reason] += elapsed_days if problem else reset_to_zero
relocation_score = weighted_sum(unserved_days, rent_burden, unemployment, risk)
```

Lifecycle: vacant land → permitted → construction → open → active → distressed → vacant, repurposed, or demolition. Moving households keep their identity, money, and schedule. Vacant space can adjust its rent or change use. Temporary failures accumulate evidence before triggering relocation.

## 6. Land value and location desirability

SC4 distinguishes land value from suitability for a particular developer. Different industries respond differently to the same location. Spatial effects and response curves generate the relevant maps. [P, chapter 10](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide), [A, land value](https://simcity4-dev.neocities.org/re/simulation).

Standardize Pexil's factors to [0,1] before combining them.

```text
amenity = sum_j(strength_j × max(0, 1 - distance_j / radius_j))
site_score[k,x] = sat(bias[k] + sum_i(weight[k,i] × factor[i,x]))
rent_target = floor_rent × (0.5 + 1.5 × site_score + demand_pressure)
rent_next = max(min_rent, ema(rent, rent_target, 0.1))
land_price = expected_annual_ground_rent / capitalization_rate
```

Bound demand pressure to keep rent feasible. Capitalization rate is a positive annual parameter in Pexil's economic data. Use actual travel times for facilities that residents must visit. Landscape, noise, and pollution can use spatial influence.

| Factor | Housing | Retail | Offices | Workshop/warehouse |
|---|---|---|---|---|
| Walkable facilities | ++ | ++ | + | 0 |
| Passing customers | ± | ++ | + | 0 |
| Freight routes/ports | 0 | + | 0 | ++ |
| Schools and healthcare | ++ | + | + | 0 |
| Pollution and noise | -- | - | - | ± |
| Skilled workers within reach | + | + | ++ | ++ |
| Land and rent costs | -- | -- | -- | -- |
| Flood/fire risk | -- | -- | -- | -- |

Households choose residences according to their budgets. Rising rents can displace workers and leave employers short-staffed.

## 7. Population, households and the labor market

SC4 represents residential wealth, education, health, age, and lot occupancy. Pexil already models home/work locations, shifts, balances and journeys in `crates/core/src/population.rs`. Household formation and capacity-constrained housing and labor markets remain planned systems. [P, chapters 7, 20–21](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide).

```text
population_next = population + births - deaths + immigration - emigration
occupied_units = count(residential_leases_active)
vacancy_rate = (available_units - occupied_units) / max(available_units,1)
participation_rate = active_labor_force / max(working_age_population,1)
unemployment_rate = people_seeking_job / max(active_labor_force,1)
```

- Households select dwellings and allocate rent and essential spending. Adults select work based on skills, compensation, commuting, shifts, and advancement.
- Unemployed residents can study, shop, and seek jobs. Remote workers have no office commute.
- Children attend age-appropriate education. Citizens age, require healthcare, retire, and leave assets according to the chosen model.
- New residents require a reserved suitable dwelling and sufficient affordability. Actual housing capacity constrains immigration.
- Each employee has an ID, a primary job and a reserved position. Additional part-time jobs must have valid schedules.

```text
job_utility(person,job) =
    offered_wage - commute_money_cost - value_of_time × commute_minutes
    + preference_bonus - skill_gap_penalty - schedule_conflict_penalty
house_utility(household,unit) =
    housing_quality + access_benefit - rent_burden - risk - moving_cost
```

Normalize utility factors or convert them into a common monetary unit. Pay wages for completed work and review job choices periodically to reduce excessive churn.

## 8. Transportation and multimodal journeys

SC4 models transport networks, commuting, and freight. Congestion affects travel speed. Atlas identifies A* pathfinding and reuse of still-valid paths. [P, chapters 19 and 32](https://sim.mastrosim.one/SimCity_4_Rush_Hour_Prima_Official_eGuide_edit-v2.pdf#page=253), [A](https://simcity4-dev.neocities.org/re/simulation).

Pexil already simulates lanes, crossings, right-of-way, metro queues and transfers, and A*. Extend the existing movement model to support activities beyond work.

| Network | Primary journeys | Constraints |
|---|---|---|
| Walking/cycling | Home, school, station, shop | Entrances, crossings, accessible paths |
| Local streets | Homes, shops, services | Lanes, speed, intersections, parking |
| Avenues/ring roads | District connections and goods | Direction, throughput, distributing traffic |
| Expressways | Interdistrict and regional travel | Ramps, elevation, speeds |
| Bus, metro, rail | Scheduled passenger travel | Capacity, waiting, transfers, fares |
| Freight rail, ferry, ports | Goods and passengers across water or regions | Terminals, payload, timetables, handling |
| Airports and spaceports | Regional and interplanetary travel | Slots, access, storage, operating conditions |

```text
load_ratio[e] = flow[e] / capacity[e]
background_travel_time[e] =
    length_km[e] / free_speed_kph[e] × 60 × (1 + alpha × load_ratio[e]^beta)
travel_cost = sum(edge_time + turn_delay + wait_time + transfer_time)
              + fare / value_of_time
```

Initial aggregate-network parameters are alpha = 0.15 and beta = 4. For microscopic vehicle queues, use measured edge travel times to avoid counting congestion twice. Closed or inaccessible edges have infinite cost. Public transport can optimize earliest arrival using schedules.

A 0.6 km edge at 36 km/h takes one minute in free flow. At 150% load, the aggregate example predicts about 1.76 minutes before junction delay. Complete journeys include access walking and waiting.

```text
job_access[i] = sum_j(open_jobs[j] × exp(-travel_minutes(i,j) / tau))
freight_access[i] = min(time_to_warehouse, time_to_port, time_to_neighbor)
on_time_rate = arrived_before_deadline / max(scheduled_trips,1)
```

Preserve active journeys or reroute them when editing roads. Record abandoned trips and waiting times. Peak-hour demand, rather than rendered vehicle count, determines capacity requirements. Distinguish passenger trips, vehicles, cargo tonnage, and duration.

## 9. Goods, retail and production chains

SC4 relates industrial growth to freight trips, jobs, and transport connections. Pexil can model physical flows in the Neon Bay supply chain.

```text
inventory_after = inventory_before + received + produced - sold - used - spoiled
production = min(machine_capacity, staffed_capacity, energy_capacity,
                 min(input_stock[i] / input_per_unit[i]))
order_qty = max(0, forecast_demand × reorder_days - stock - inbound_confirmed)
shipment_cost = distance_cost + vehicle_cost + handling_cost + delay_cost
profit = sales - wages - input_cost - rent - utilities - tax - transport
```

Consume inputs according to realized production. Orders progress through requested, reserved, loading, in transit, delivered, failed, and canceled states. At any instant, inventory at a warehouse, in a vehicle, or at a store has one owner and location.

Example: a port receives 200 food crates and reserves 60 for a store. A truck loads and delivers 40. The combined stock changes only when goods enter, are produced, consumed, or lost. A canceled delivery releases the reservation or records the actual recovery location.

## 10. City economy and treasury

SC4 charges taxes by developer group, with building value and occupancy contributing to the tax base. It budgets expenses across departments, supports loans and trade, and has a bankruptcy condition. [P, chapter 13](https://sim.mastrosim.one/SimCity_4_Rush_Hour_Prima_Official_eGuide_edit-v2.pdf#page=150), [A, treasury](https://simcity4-dev.neocities.org/re/city).

Pexil should use a transaction ledger with integer minor currency units.

```text
income = income_tax + property_tax + business_tax + service_fees
         + import_export_fees + grants
expense = payroll + operations + maintenance + purchases + subsidies
          + interest + public_construction + debt_principal_paid
cash_next = cash + collected_income - expense + newly_issued_debt
operating_balance = recurring_income - recurring_expense
property_tax = assessed_value × annual_rate / periods_per_year
income_tax = taxable_wages × effective_rate
business_tax = max(taxable_profit, 0) × effective_business_rate
```

Service fees are income to the provider and expenses to the customer. Borrowing adds cash and a repayment obligation. Example: beginning cash 100,000, recurring revenue 25,000, recurring costs 20,000, construction 14,000 and borrowing 10,000 gives closing cash 101,000 and an operating surplus of 5,000.

### Funding, maintenance, and borrowing

```text
funding_ratio = actual_funding / max(required_funding,1)
service_capacity = nominal_capacity × efficiency(funding_ratio) × condition
maintenance_backlog_next = max(0, backlog + required_work - completed_work)
condition_next = sat(condition - wear_rate(load) + repair_effect)
interest_for_period = outstanding_principal × annual_rate / periods_per_year
```

- Preview lifetime construction and operating costs and estimated overload dates.
- Maintain cash reserves and report the time remaining before wages cannot be paid. Support spending adjustments, borrowing, and restructuring.
- Account for transport, power, water, sanitation, administration, education, healthcare, safety, parks, and capital investment by department or facility.
- Tune difficulty via starting capital, fiscal support, labor availability, and warning frequency.

SC4 Deluxe starts with 500,000/200,000/100,000 units on Easy/Medium/Hard. Atlas confirms budget failure at the monthly close when treasury reaches −100,000 or below. [P, chapter 31](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide), [A](https://simcity4-dev.neocities.org/re/city). Pexil requires its own economy calibration.

## 11. Electricity, water, sewerage and waste

SC4 allocates power and water through connected networks, source capacity, funding, and wear. Atlas reports experiments on coverage and shortages. [A, power/water](https://simcity4-dev.neocities.org/re/simulation), [P, chapter 17](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide).

### 11.1. Electricity

Represent generators, substations, lines, batteries, and consumers in a connected network.

```text
generation = nominal_kW × availability × fuel_ratio × condition
usable_kW = min(generation + import + battery_discharge, network_transfer_capacity)
served_kW = min(requested_kW, allocated_kW)
coverage = sum(served_kW) / max(sum(requested_kW),1)
battery_kWh_next = battery_kWh + charge_kW × dt × efficiency
                   - discharge_kW × dt / efficiency
```

Balance kW within each component and account for energy in kWh over time. Critical loads can receive priority and backup power. Renewables depend on weather, and fuel-powered generators consume physical inventory. Power failure reduces production and disrupts pumps and electric transport.

If network A has 300 kW spare and B needs 100 kW, B requires either a sufficient connection or local generation.

### 11.2. Clean water, sewage, and flooding

```text
water_output_m3 = nominal_m3 × powered_ratio × condition × source_quality_factor
delivered_m3 = min(source_supply_m3, pipe_throughput_m3, demand_m3)
water_stock_next = stock + production + import - delivered - leakage - export
sewage_m3 = household_water_use × return_rate + industrial_effluent
untreated_m3 = max(0, sewage_m3 - treatment_capacity_m3)
flood_volume_next = max(0, flood_volume + rainfall × catchment_area
                        - drained - infiltrated - released)
```

Model sources, pumps, pipes, reservoirs, and consumers. Contaminated sources reduce usable water or require treatment. Drainage depends on terrain, staging capacity, and pumps. Convert rainfall to meters before multiplying by catchment area in m². Overflow floods low roads, tunnels, or facilities.

### 11.3. Waste and recycling

```text
waste_generated = household_waste + business_waste + construction_waste
uncollected_next = max(0, uncollected + generated - collected)
collected = min(available_waste, vehicle_capacity × completed_runs)
landfill_remaining_next = landfill_remaining - delivered_to_landfill
waste_to_energy_kWh = burned_tonnes × energy_yield
```

Collection routes connect waste sources to facilities. Recycling, composting, landfill and incineration have different capacities, costs and externalities. If a truck cannot arrive, waste remains on the vehicle or at the collection point. Track uncollected waste, days of landfill capacity remaining, recycling rate and cost per tonne.

## 12. Environment, pollution and weather

SC4 includes air, water, garbage, and radiation pollution. Atlas describes building and traffic sources influencing health and desirability. [P, chapter 14](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide).

Pexil can calculate spatial fields over cells or coarse blocks.

```text
source_contribution(d) = emission × max(0, 1 - d / influence_radius)
exposure_target[x] = sum(source_contribution) + traffic_emission - mitigation[x]
air_next[x] = ema(air[x], max(0, exposure_target[x]), response_rate)
traffic_emission = sum(vehicle_km[mode] × emission_per_km[mode])
noise_target[x] = sum(activity_noise_weight × distance_attenuation)
```

Use a normalized 0–100 air-quality or pollution index initially. A later physical model needs consistent concentration units and calibration. Add directional wind, downstream water transport, shade and heat, and rainfall exposure. Physical decibel values require logarithmic aggregation.

Report air and water quality, noise, shade and heat per district. These influence health, productivity, energy use and migration. Trees and parks improve local climate and amenities subject to location, land, and maintenance.

## 13. Public services, education and healthcare

Coverage, capacity, and funding are independent decisions. In SC4, school and hospital funding affects service delivery, overcrowding lowers effectiveness, and education and health accumulate over time. [P, chapters 20–21](https://sim.mastrosim.one/SimCity_4_Rush_Hour_Prima_Official_eGuide_edit-v2.pdf#page=273).

Pexil can serve demand through assignments and actual journeys.

```text
reachable_demand = count(eligible_people with reachable_service)
effective_capacity = nominal_capacity × staffing × funding_efficiency × uptime
coverage = eligible_people_with_access / max(eligible_people,1)
service_ratio = completed_service / max(requested_service,1)
service_quality = sat(staffing_quality × min(1, effective_capacity / max(demand,1)))
```

Residents may be able to reach several facilities, but can use only one service reservation for an overlapping time slot.

### Education and training

- Provide age-appropriate schools, vocational training, higher education, library services and research as progression permits.
- Schools depend on timetables, age groups, seats, staff and accessible trips.

```text
skill_next = clamp(skill + attended_hours × learning_rate × service_quality
                   - skill_decay, 0, skill_max)
qualified_workers[sector] = count(people meeting sector requirements)
```

Graduates move into the labor market. Skilled employment becomes more abundant when qualified workers are available and businesses invest.

### Healthcare

```text
health_next = clamp(health + treatment_gain + preventive_gain
                    - aging_loss - exposure_loss - untreated_loss, 0,100)
expected_life_years = health_to_life_curve(health, age_group)
```

Disease and mortality probabilities depend on age and living conditions. Clinics and hospitals require schedules, beds, personnel, power, water, medicines and appropriate access for ambulances. Serious problems should develop at a pace that gives players time to understand and address them.

## 14. Crime, fire and emergencies

SC4 models crime risk, protection and detention, alongside ignition, fire spread and suppression. [P, chapters 15 and 18](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide), [A, fire/crime](https://simcity4-dev.neocities.org/re/simulation).

Pexil can derive incident rates from situational vulnerability, opportunity and prevention, without assigning fixed risk to income categories.

```text
incident_rate = base_rate × opportunity × vulnerability × prevention_factor
p_incident = 1 - exp(-incident_rate × dt)
response_time = dispatch_delay + route_time + access_delay
loss = severity × exposure × delay_multiplier(response_time)
fire_risk = ignition_probability × flammable_material_factor × dryness
fire_intensity_next = max(0, fire_intensity + spread_gain - suppression)
```

Police receive calls and dispatch available units over the network. Fire response requires staff, vehicles, water and access. Give emergency transport operational priority. Available responders constrain simultaneous response. Broken networks, structural degradation, electrical failures and environmental hazards increase risk.

Track detection → dispatch → travel → intervention → containment → repair and recovery. Players can open alternatives, evacuate, prioritize equipment and isolate unsafe sources.

## 15. Parks, landscape, trust and satisfaction

SC4 aggregates local satisfaction with the mayor using the resident population. Public amenities, living conditions and policy changes are relevant inputs. [P, chapters 16 and 22](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide).

```text
life_satisfaction[p] = weighted_mean(
  housing_security, affordability, health, job_match, service_access,
  leisure, safety, air_quality, commute_satisfaction
)
district_satisfaction = mean(values for actual residents)
trust_next = ema(trust, weighted_mean(satisfaction, reliability, fiscal_stability), k)
```

Weight citywide indicators by actual residents. Transient effects such as a festival, blackout or road closure fade over time. Continuing conditions keep affecting satisfaction.

Parks have capacity, accessibility, activities and spatial effects. Landmarks can attract visitors, reinforce identity and generate revenue when accessible. Show whether dissatisfaction comes from rent, commuting, school shortages or unreliable services.

## 16. Policies and regulation

SC4 ordinances have eligibility conditions, costs and effects across multiple simulators. [P, chapter 24](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide).

| Proposed Pexil policy | Expected effect | Cost or constraint |
|---|---|---|
| Transit fare support | Higher public transport demand | Subsidies and additional trips |
| Water/energy conservation | Reduced consumption per resident | Program costs and compliance |
| Waste separation | More material recovered | Separate collection and facilities |
| Training grants | Better access to skills | Teachers, funding and seats |
| Emissions restriction | Improved air quality | Compliance cost and plant upgrades |
| Affordable housing | More affordable leases | Land, public funds and investment capacity |
| Residential noise reduction | Better sleep and health | Restricted freight delivery hours |

```text
effective_multiplier = product(active_policy_multiplier)
effective_offset = sum(active_policy_additive_offset)
monthly_policy_cost = fixed_cost + participant_count × per_participant_cost
```

Each policy declares affected simulators, activation timing and intended outcomes. Conflicting policies need explicit priority or compatibility rules.

## 17. Terrain, construction and disasters

SC4 lets players alter terrain before and after establishing a city. Elevation and water levels affect construction and networks. [A, terrain](https://simcity4-dev.neocities.org/re/terrain), [P, chapters 5–6, 27 and 37](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide).

Pexil can support:

- Grading, excavation, elevation, slopes, bridges, tunnels, shorelines, drainage, trees and protected land. Preview collisions and cost.
- Terrain gradient `slope = abs(height_b-height_a)/horizontal_distance`. Building data declares slopes, foundations, clearances and levels.
- Fire, flooding, resource shortages, road disruptions, storms, industrial incidents and transport accidents driven by scenarios or modeled risks.
- Consequences in operational capacity, closed routes, damaged buildings, evacuation demand, cargo loss and emergency spending.
- Recovery through work orders, crews, materials, access and money.

```text
hazard_damage = event_intensity × exposure × vulnerability × (1 - mitigation)
repair_days = repair_work_required / max(assigned_work_per_day, epsilon)
```

Combine disasters with regional interdependence. A closed port can disrupt several districts' input supply. A blackout can stop transit, pumps and refrigeration. Report the source, affected facilities and expected restoration.

## 18. Intercity and regional markets

SC4 cities exchange demand and services through connections. The active city operates in detail while inactive cities are represented by summaries and extrapolation. [P, chapters 25–26](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide), [A, region](https://simcity4-dev.neocities.org/re/region).

Pexil can extend city summaries to the planetary map while keeping actual shipment contracts and journeys described in [Planetary 4X](PLANETARY_4X.md).

```text
exportable = max(0, production + available_stock - local_need - safety_stock)
transfer = min(exportable, importer_need, contract_remaining, route_capacity)
seller_receipt = transfer_delivered × agreed_price
buyer_payment = seller_receipt + transport_and_handling_fees
```

Contracts record route, commodity or service, amount and period units, price, duration, allocation priority and shortage handling. Cargo settlement follows delivery or deposit terms, while electricity and water use period-based transfer capacity and waste uses individual shipments.

Offscreen cities update grouped population, capacity, employment, stock, contracts, links and environmental indicators at coarser intervals. Restore detailed state from its saved contents and confirmed transactions when entering the city. Preserve ownership and quantities across both update models.

## 19. Urban progression

### 19.1. SimCity 4 reference progression

Prima describes stages from city founding through essential services, residential expansion, quality of life, economic centers, density, efficiency, and regional specialization. These are suggested rhythms for play. Building growth stages and rewards have their own eligibility conditions.

| Prima's city development phase | Approximate city population | Simulated years |
|---|---:|---:|
| Site selection and preparation | 0 | Before founding |
| Town | 0–500 | 0–1 |
| Public safety | 500–1,500 | 1–3 |
| Basic services | 1,500–4,000 | 3–5 |
| Expansion | 4,000–18,000 | 5–10 |
| Quality of life | 18,000–30,000 | 10–20 |
| Business development | 30,000–50,000 | 20–36 |
| Density and efficiency | 50,000–120,000 | 36–50 |
| Regional specialization | Region around 500,000 | 50+ |

Sources: [P, chapter 2, pp. 7–12](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide), [P, chapters 11, 23, 31 and 35](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide).

### 19.2. Proposed Pexil milestones

Population ranges are calibration scenarios. Progression gates must use measured demand and capacity. Specialization can start when the relevant requirements are fulfilled.

| Milestone | Reference population | New experiences and facilities | Proposed conditions | New pressure |
|---|---:|---|---|---|
| 0. Site selection | 0 | Terrain, roads, sources, land reserves | Access and basic supply | Terrain, hazards, distance |
| 1. Settlement | 0–500 | Homes, shops, workshops, local roads | Housing, accessible work, electricity | Capital, housing, access |
| 2. Town | 500–2,000 | Waste collection, water, fire station, basic school | Essential services and viable recurring revenue | Early shortages and overload |
| 3. Growing neighborhoods | 2,000–8,000 | Commercial corridors, bus, warehouse, clinic | Service access, utility reserve, freight terminal | Commutes, inventory, housing |
| 4. City | 8,000–25,000 | Avenues, stations, trade school, hospital, mid-rise | Useful transit, diverse employers, fiscal stability | Congestion, pollution, rent |
| 5. Regional center | 25,000–60,000 | Metro, ports, high-rise, university, distribution | Skilled labor, regional transport capacity | Peak demand, skills, land price |
| 6. Metropolis | 60,000–100,000+ | Multilevel infrastructure, airport, redundant utilities | Load-tolerant services, several job centers, reliable logistics | Maintenance and cascading risk |
| 7. Metropolitan region | Multiple cities | Specialized cities, regional rail and contracts | Export capacity, stable connections and specialization | Cross-city coordination |
| 8. Planet and orbit | Depends on map | Spaceport, orbital industry, settlements | Research, manufacturing, supply and transport | Long journeys, offworld chains |

Milestones can unlock building options, policies, management tools, permits, or public projects. Engineering and construction requirements still determine local feasibility.

### 19.3. Unlock formula

```text
can_unlock(feature) =
    all(required_milestones)
    and population >= min_population
    and measured_demand >= threshold
    and rolling_finance_days >= stability_days
    and available_research >= required_research
```

Requirements depend on the feature. Metro can become viable early along a dense, high-demand corridor. A university can require applicants and staff. Spaceports depend on manufacturing and research. Use rolling stability windows to avoid unlocking on short-lived spikes. Creative mode can expose all building options.

### 19.4. Rewards, challenges and observation

SC4 awards special buildings through simulation achievements, and Rush Hour vehicle missions unlock some rewards. [P, chapters 23 and 35](https://sim.mastrosim.one/SimCity_4_Rush_Hour_Prima_Official_eGuide_edit-v2.pdf#page=443).

Pexil can award special building permits, upgrades, investment grants or events for achievements such as reducing journey times, recovering from a flood, fulfilling a shipment, completing a residential district or educating enough specialists. The existing citizen-following view can support journey or shift objectives. Creative building remains freely available.

## 20. Management interface and causal inspection

SC4 provides data views, graphs, opinion indicators, lot queries and route queries. [P, chapters 12 and 32](https://archive.org/details/SimCity_4_Rush_Hour_Prima_Official_eGuide).

| Pexil data view | Information | Player interaction |
|---|---|---|
| RCI and sector demand | Missing housing/jobs, projects and vacancies | Filter sector and eligible lots |
| Population, skill and income | Household structure, age, unemployment | Select district, household or trip |
| Housing | Rent, capacity, vacancies | Inspect affordability and zoning |
| Transport | Flow, lane loads, queues, p50/p95, blocked routes | Inspect edge, station, traveler or cargo |
| Logistics | Inventory, overdue deliveries and orders | Inspect order and interruption |
| Electricity and water | Output, load, reserve, unserved areas | Inspect network and load allocation |
| Schools, healthcare, response | Coverage, capacity, quality and response time | Inspect facility and demand |
| Environment and risk | Air, noise, flood, fire | Inspect causes and effects |
| Development | Density, land value, construction, vacancies | Inspect constraints and unlocks |
| Budget | Cash, debt, monthly balances, expected costs | Adjust funding, taxes and policies |
| Region | Reserves, contracts, routes and capacity | Open partner or route |

Each indicator needs units, update interval, scope, and access to underlying causes. Selecting a geographic area or corridor filters the same map and contextual plan panel. Active directives, proposals, implementation progress and observed resident effects remain visible through the relevant geographic layers. Warnings carry an entity ID, reason, severity, start time, recovery options, and resolution time. Merge warnings from a common network failure to expose its cause.

## 21. Simulation architecture for Pexil World

The current README and runtime use Rust/Wasm for world generation and transport simulation with TypeScript/Web Workers for scheduling and rendering. New authoritative simulation logic belongs in the Rust core. Pexil should define its own data and algorithms.

| System | Existing integration point | Required design |
|---|---|---|
| Zoning and buildings | `world.rs`, `plan.rs`, `buildings.rs` | Lot identity, uses and capacity, permits and lifecycle |
| Labor and households | `population.rs`, `population.worker.ts` | Stable household/person IDs, job and housing markets, population changes |
| Transport | `roads.rs`, `traffic.rs`, `rail.rs` | Entrances, journey purposes, freight and accessibility |
| Utilities | Lot and network foundation | Independent power, water and sewerage graphs |
| Budget | Individual balances in `population.rs` | Ledger, businesses, municipal accounts and contracts |
| Services and environment | Building location data | Service networks, spatial fields, capacity matching |
| Management UI | `road-editor.ts`, `monitor.ts`, `transit.ts` | Data views and causal inspection |
| Regions and 4X | [Planetary 4X](PLANETARY_4X.md) | Regional state, transport, trade |

Building records should include `building_kind`, `lot_id`, `capacity[]`, `utility_demand[]`, `service_output[]`, `construction_recipe`, `maintenance_cost`, `condition` and `upkeep_schedule`. Version configuration curves and tuning. Save runtime states, schedules, reservations, inventories, debt, money, events and statistics.

### Daily processing order

```mermaid
flowchart TD
  A[Close previous trips and transactions] --> B[Update networks, capacity and stock]
  B --> C[Assess access, services and environment]
  C --> D[Household, employment and business decisions]
  D --> E[Schedule trips, production and construction]
  E --> F[Execute daily schedules]
  F --> A
  A --> G{Month close?}
  G -->|Yes| H[Post accounts, wear, policies and milestones]
  G -->|No| B
  H --> B
```

- Use invalidated regions and caches in large networks. Recompute affected journeys when appropriate.
- Index housing and job candidates by group and location before routing.
- Update environmental fields in cell/block batches. Detailed inspection can be localized while ownership remains consistent.
- Commit topology edits and transfers atomically. Persist period/transaction IDs to prevent duplicate writes after loading.
- Aggregate statistics before Wasm transfer. Camera bounds determine rendering. Offscreen residents remain part of the scheduled simulation.
- Retain the existing 10 Hz vehicle simulation as the transport cadence.

## 22. Integration sequence and verification

Use the [City Simulation Implementation Plan](CITY_SIMULATION_IMPLEMENTATION_PLAN.md) as the delivery authority for the map-driven experience. Its M0–M2 milestones first establish the complete loop from area selection through automatic development to measured resident effects. The following table relates the underlying simulation systems to the historical A–G [City Master Plan](CITY_MASTER_PLAN.md) design phases.

| Phase | New systems | Acceptance evidence |
|---|---|---|
| A. Land | Lots, entrances, zoning, construction feasibility, stable IDs | Lots have valid ownership and persist through round trips |
| B. Households and work | Dwelling/job slots, shifts, wages, expenses, trips | Trace one household through a day, verify slots and money |
| C. Businesses and goods | Market, stocks, orders, private projects, taxes | Inventory conserved and financial records reconcile |
| D. Infrastructure | Power, water, waste, services, environment | A network shortage has a traceable affected area and recovery |
| E. Quality of life | Land value, skills, health, amenities, events | Service improvements yield gradual measurable changes |
| F. Progression | Density, unlocks, contracts and regional growth | Milestone conditions verified and trade reconciled |
| G. Scale | Aggregation, benchmarking, long-term saves | Measure 100,000 residents on 128×128, with simulation and rendering assessed independently |

### Standard simulation scenarios

| Scenario | Expected results |
|---|---|
| Employment shortage and excess housing | Unemployment rises, residential construction slows, residents may seek remote jobs |
| Housing shortage and excess jobs | Vacancies fall, prices react, long commuting increases, affordable housing addresses the shortage |
| Bridge closed at rush hour | Route costs rise, travelers change mode or wait, people and reservations reconcile |
| Metro capacity increase | Queue and journey p95 improve when throughput was binding |
| Isolated power failure | Dependent consumers lose service, backup power supplies critical loads, pump output falls |
| Water shortage and contamination | Unserved households identified, treatment restores usable supply |
| Overcrowded school | Service effectiveness falls, new seats/staff gradually improve skill growth |
| Flooded warehouse approach | Orders arrive late, goods remain at known locations, backlog clears after reopening |
| Borrow to construct a station | Treasury, principal, interest and fare revenue reconcile |
| Regional transition | Arriving people, money, goods and saves remain consistent |
| 100,000-resident growth | Housing, employment, utility capacity, RAM, tick p95, frame time and rerouting tracked |

Conservation checks include population by state, residential and job reservations against capacity, utilities against generation and throughput, nonnegative inventory, identifiable financial transactions, and unique journey and payment IDs.

## 23. Remaining SC4 research gaps

| Subject | Evidence and next research |
|---|---|
| OpenSC4 specifications | The indexed README establishes project scope and self-reported results. The Rust repository and specs remain inaccessible. Recheck when available before relying on individual formulas from that project. |
| Demand, taxation, developer selection | Relationships and some curves are documented. Complete per-category parameters and version effects have not been extracted into a dataset. |
| Progression and rewards | Prima contains detailed stage and reward tables, including expansion changes. Pexil's own milestones require balancing. |
| Transport, utilities and services | Atlas reports algorithms and selected experiments. Additional edge cases have not been tested directly against SC4 for this reference. |
| Building data, prices, coverage | The guide has version-dependent catalogs. Pexil uses its own architectural catalog and simulation units. |
| Cross-city interaction | Prima and Atlas document extrapolation and regional summaries. Pexil requires validation of trips and contracts across maps. |

## 24. Source index

| Gameplay system | Prima chapter and starting printed page | Atlas |
|---|---|---|
| Starting play, life cycle, modes and terrain | 1–6, pp. 2–38 | [Terrain](https://simcity4-dev.neocities.org/re/terrain) |
| RCI, occupancy, demand, zoning, desirability and development | 7–11, pp. 54–108 | [Simulation](https://simcity4-dev.neocities.org/re/simulation) |
| Management and finances | 12–13, pp. 123–144 | [City](https://simcity4-dev.neocities.org/re/city) |
| Pollution, crime and mayor rating | 14–16, pp. 158–186 | [Simulation](https://simcity4-dev.neocities.org/re/simulation) |
| Utilities and safety | 17–18, pp. 200–222 | [Simulation](https://simcity4-dev.neocities.org/re/simulation) |
| Transportation | 19, 32, pp. 235, 378 | [Simulation](https://simcity4-dev.neocities.org/re/simulation) |
| Education and healthcare | 20–21, pp. 254–268 | [Simulation](https://simcity4-dev.neocities.org/re/simulation) |
| Parks, rewards and ordinances | 22–24, pp. 275–302 | [Simulation](https://simcity4-dev.neocities.org/re/simulation) |
| Regional play and business deals | 25–26, pp. 306–318 | [Region](https://simcity4-dev.neocities.org/re/region) |
| Disasters, landmarks, tools and customization | 27–30, pp. 325–351 and 37, p. 458 | [Terrain](https://simcity4-dev.neocities.org/re/terrain) |
| Rush Hour, difficulty, vehicles and My Sims | 31–37, pp. 367–458 | [Engine Atlas](https://simcity4-dev.neocities.org/) |
| Declarative tuning data | Multiple chapters | [Property census](https://simcity4-dev.neocities.org/re/properties) |
