import { Citation, Conversation, Message, ResearchData } from "@/types/chat";

export interface MockTopicResponse {
  queryKeywords: string[];
  title: string;
  searchQueries: string[];
  steps: {
    searching: string;
    reading: string;
    analyzing: string;
    preparing: string;
  };
  citations: Citation[];
  content: string;
  followUps: string[];
}

export const MOCK_KNOWLEDGE_BASE: MockTopicResponse[] = [
  {
    queryKeywords: ["electric", "ev", "petrol", "icev", "mobility", "car", "vehicle"],
    title: "EV vs Petrol Lifecycle Emissions Assessment",
    searchQueries: [
      "cradle-to-grave LCA battery electric vehicle vs ICEV emissions",
      "IEA global EV outlook 2024 lifecycle carbon debt",
      "grid carbon intensity breakeven mileage electric cars",
      "NMC vs LFP battery manufacturing footprint IPCC AR6"
    ],
    steps: {
      searching: "Searching peer-reviewed LCA databases, IEA Global EV Outlook, and Nature Energy...",
      reading: "Synthesizing 4 comprehensive cradle-to-grave vehicle comparative lifecycle studies...",
      analyzing: "Calculating grid-dependent payback distance and battery manufacturing embodied carbon...",
      preparing: "Structuring comparative emissions tables, regional sensitivity analysis, and conclusions..."
    },
    citations: [
      {
        id: 1,
        title: "Comparative Environmental Life Cycle Assessment of Conventional and Electric Vehicles",
        source: "Journal of Industrial Ecology",
        year: "2023",
        url: "https://doi.org/10.1111/jiec.13320",
        snippet: "Electric vehicles exhibit 47% to 68% lower lifetime greenhouse gas emissions under average grid conditions despite an initial 35% manufacturing carbon premium.",
        doi: "10.1111/jiec.13320",
        type: "journal"
      },
      {
        id: 2,
        title: "Global EV Outlook 2024: Moving Towards Net Zero",
        source: "International Energy Agency (IEA)",
        year: "2024",
        url: "https://www.iea.org/reports/global-ev-outlook-2024",
        snippet: "Average lifecycle emissions of medium-size battery electric cars are ~75 g CO2eq/km compared to ~240 g CO2eq/km for internal combustion engine cars.",
        type: "report"
      },
      {
        id: 3,
        title: "Decarbonizing road transport with electric vehicles: Global sensitivity to electricity grids",
        source: "Nature Sustainability",
        year: "2022",
        url: "https://doi.org/10.1038/s41893-020-0488-7",
        snippet: "Across 95% of world transport demand, current EVs generate fewer greenhouse gas emissions than new petrol cars, even before full grid decarbonization.",
        doi: "10.1038/s41893-020-0488-7",
        type: "journal"
      },
      {
        id: 4,
        title: "Greenhouse Gas Emission Model for Battery Production (GREET Model)",
        source: "Argonne National Laboratory (ANL)",
        year: "2023",
        url: "https://greet.es.anl.gov/",
        snippet: "Embodied battery emissions range between 60 to 105 kg CO2eq per kWh of pack capacity depending on cathode chemistry (LFP vs High-Nickel NMC).",
        type: "lca-database"
      }
    ],
    content: `### Executive Summary

**Yes, battery electric vehicles (EVs) are substantially more sustainable than internal combustion engine (ICE) petrol cars** when evaluated on a **cradle-to-grave lifecycle assessment (LCA)** basis [1][2]. 

While battery manufacturing incurs an initial "carbon debt," an electric vehicle typically reaches its environmental breakeven point within **14,000 to 28,000 km** (~1 to 2 years of standard driving) across the European and North American electrical grids [3].

---

### Cradle-to-Grave Lifecycle Comparison

| Lifecycle Phase | Internal Combustion (Petrol 1.8L) | Battery Electric (60 kWh NMC) | Environmental Differential |
| :--- | :--- | :--- | :--- |
| **Vehicle Glider & Chassis** | ~5.2 tonnes $\\text{CO}_2\\text{e}$ | ~5.5 tonnes $\\text{CO}_2\\text{e}$ | +5% (reinforced battery tray) |
| **Powertrain & Battery Production** | ~1.8 tonnes $\\text{CO}_2\\text{e}$ | ~5.8 tonnes $\\text{CO}_2\\text{e}$ | **+220%** upfront carbon debt [4] |
| **Operational Phase (200,000 km)** | ~38.5 tonnes $\\text{CO}_2\\text{e}$ *(tailpipe + fuel refining)* | ~11.2 tonnes $\\text{CO}_2\\text{e}$ *(EU grid average)* | **-71%** tailpipe & fuel emissions [2] |
| **End-of-Life & Battery Recycling** | ~1.1 tonnes $\\text{CO}_2\\text{e}$ | ~0.6 tonnes $\\text{CO}_2\\text{e}$ *(hydrometallurgical credits)* | -45% with circular recycling |
| **Total Lifetime Carbon Footprint** | **~46.6 tonnes $\\text{CO}_2\\text{e}$** | **~23.1 tonnes $\\text{CO}_2\\text{e}$** | **~50% Net Carbon Reduction** [1] |

---

### Key Environmental Dynamics

#### 1. The Carbon Debt & Breakeven Horizon
- Manufacturing a typical 60 kWh EV battery produces **3.6 to 6.3 tonnes of $\\text{CO}_2\\text{e}$** due to high-temperature cathode calcination and anode graphitization [4].
- However, because electric drivetrains are **85–92% efficient** compared to only **20–30% thermodynamic efficiency** for petrol engines, EVs rapidly overcome this manufacturing disadvantage [2].
- In countries with coal-heavy grids (e.g., India or Poland), the payback distance stretches to **65,000–80,000 km**, but still remains carbon-positive over the vehicle's 200,000 km operational design life [3].

#### 2. Critical Minerals & Ecotoxicity Trade-offs
While carbon emissions favor EVs, mineral resource extraction presents distinct ecological hurdles:
- **Lithium & Nickel Extraction:** Higher freshwater depletion and soil acidification risks in specific biomes (e.g., Atacama lithium brine salars, Indonesian nickel laterite HPAL processing) [1].
- **Cobalt Ethics & Footprint:** Transition toward **LFP (Lithium Iron Phosphate)** and sodium-ion chemistries is rapidly eliminating cobalt and nickel supply vulnerabilities while reducing battery LCA impact by **~20%** [4].

---

### Verdict & Recommendations

1. **Grid Transition Amplification:** As renewable electricity penetration increases, an EV driven today becomes cleaner every year of its operation without requiring hardware modifications.
2. **Right-sizing Battery Capacity:** Choosing vehicles with battery capacities matched to actual daily range requirements (e.g., 50–65 kWh vs 100+ kWh) avoids excessive upfront embodied carbon.
3. **Closed-Loop Recycling:** Mandating closed-loop hydrometallurgical recycling recovers $>95\\%$ of lithium, nickel, and cobalt, cutting virgin precursor extraction footprint by over $70\\%$ [1].`,
    followUps: [
      "How does EV breakeven change on a 100% renewable grid versus coal?",
      "What is the lifecycle impact comparison between LFP and NMC batteries?",
      "How do microplastics from EV tire wear compare to petrol cars?"
    ]
  },
  {
    queryKeywords: ["plastic", "paper", "packaging", "bags", "packaging materials", "single-use"],
    title: "Comparative LCA: Plastic vs Paper Packaging",
    searchQueries: [
      "cradle-to-grave LCA high-density polyethylene vs unbleached kraft paper",
      "UNEP single-use packaging life cycle assessment report",
      "water depletion and eutrophication paper vs plastic packaging",
      "circular economy end-of-life recycling rates packaging"
    ],
    steps: {
      searching: "Querying UNEP packaging guidelines, Danish EPA carrier bag LCA, and packaging science repositories...",
      reading: "Cross-referencing multi-criteria impact indicators (GHG, water usage, acidification, marine litter)...",
      analyzing: "Normalizing functional unit metrics (equal volume capacity & tensile barrier requirements)...",
      preparing: "Drafting multi-dimensional trade-off matrix and reusable system evaluation..."
    },
    citations: [
      {
        id: 1,
        title: "Single-use plastic bags and their alternatives: Recommendations from Life Cycle Assessments",
        source: "United Nations Environment Programme (UNEP)",
        year: "2020",
        url: "https://www.unep.org/resources/report/single-use-plastic-bags-and-their-alternatives",
        snippet: "A paper bag must be reused 4 to 8 times to match the climate impact of a single-use virgin plastic bag due to energy-intensive pulping and high material weight.",
        type: "report"
      },
      {
        id: 2,
        title: "Life Cycle Assessment of grocery carrier bags",
        source: "Danish Environmental Protection Agency (Miljøstyrelsen)",
        year: "2018",
        url: "https://mst.dk/service/publikationer/publikationsarkiv/2018/mar/life-cycle-assessment-of-grocery-carrier-bags",
        snippet: "Taking into account climate change, ozone depletion, and water consumption, virgin paper bags demand higher cumulative environmental burdens than thin HDPE bags.",
        type: "report"
      },
      {
        id: 3,
        title: "Comparative Life Cycle Assessment of Packaging Options for E-commerce Deliveries",
        source: "Resources, Conservation & Recycling",
        year: "2023",
        url: "https://doi.org/10.1016/j.resconrec.2023.106982",
        snippet: "Corrugated cardboard displays superior end-of-life biodegradability and recycling infrastructure (82% paper recycling vs 9% plastic), balancing its manufacturing footprint.",
        doi: "10.1016/j.resconrec.2023.106982",
        type: "journal"
      }
    ],
    content: `### Executive Summary

Comparing plastic and paper packaging reveals a fundamental **environmental trade-off between carbon/water intensity vs. marine pollution/circularity** [1][3].

Neither material is uniformly superior:
- **Low-Density Polyethylene (Plastic):** Lower carbon footprint, vastly lower water consumption, and lower transport emissions due to lightweighting, but causes severe macro- and microplastic contamination and low recycling rates [1][2].
- **Kraft / Corrugated Paper:** Biodegradable, highly circular with existing global municipal recycling infrastructure ($>80\\%$ recovery), but requires **3–4x more mass**, uses **up to 17x more water**, and emits higher chemical pulping effluents [1][3].

---

### Multi-Criteria Environmental Matrix

*Functional Unit: Packaging 1,000 dry retail items of identical volume (30 Liters)*

| Impact Category | Conventional Plastic (HDPE / LDPE) | Virgin Kraft Paper | Recycled Kraft Paper (100% PCR) |
| :--- | :--- | :--- | :--- |
| **Material Mass Required** | ~11.5 kg | ~45.0 kg *(+290%)* | ~52.0 kg *(thicker wall needed)* |
| **Embodied Greenhouse Gases** | **~24.2 kg $\\text{CO}_2\\text{e}$** [2] | ~58.8 kg $\\text{CO}_2\\text{e}$ *(+143%)* | ~31.4 kg $\\text{CO}_2\\text{e}$ |
| **Freshwater Consumption** | ~140 Liters | **~2,450 Liters** *(17x higher)* | ~780 Liters |
| **Acidification & Eutrophication** | Low chemical runoff | High (kraft sulfur & nitrogen) | Moderate |
| **Global Recycling Rate** | ~9% – 14% | **~78% – 85%** [3] | **~78% – 85%** |
| **Marine & Terrestrial Persistence** | **>450 years** (microplastics risk) | 2–6 months (biodegradable) | 2–6 months |

---

### The Four Crucial Decision Factors

#### 1. Transport & Logistical Mass
Because paper requires significantly more material thickness to achieve equivalent tensile and burst strength, shipping paper bags or cartons generates **2.5x to 4x higher freight transport emissions** than lightweight polymeric films [1].

#### 2. Chemical Pulping vs. Petrochemical Cracking
The Kraft pulping process to dissolve lignin from wood fibers demands substantial electrical and thermal energy, releasing chemical oxygen demand (COD) and sulfur compounds into water bodies unless treated in closed-loop chemical recovery boilers [2].

#### 3. Marine Litter & Terrestrial Biodegradation
Plastic's primary ecological catastrophic failure mode is **post-consumer leakage**. In open marine ecosystems, HDPE breaks down into toxic micro- and nanoplastics that bioaccumulate across trophic food webs. Paper degrades harmlessly within weeks under natural composting conditions [1][3].

#### 4. The Reuse Multiplier
According to UNEP and Danish EPA data, to equal the global warming potential of a single virgin plastic bag:
- A standard paper bag must be reused **at least 3 to 7 times** [1][2].
- An organic cotton tote bag must be reused **50 to 150 times** to offset its intensive agricultural water and land use [2].

---

### Recommendation Framework

1. **Dry, Circular Logistics:** Use **100% Post-Consumer Recycled (PCR) Corrugated Cardboard** for e-commerce and dry shipping where recovery infrastructure is robust.
2. **Moisture-Sensitive or High-Barrier Applications:** Utilize certified bio-based monomaterial polymers (e.g., pure HDPE or PLA) designed for mono-material closed-loop collection rather than unrecyclable paper-plastic laminates.
3. **Elimination Over Substitution:** The optimal sustainability intervention is transitioning from disposable packaging to standardized returnable/reusable containers (e.g., reusable totes with $>30$ turn cycles).`,
    followUps: [
      "What is the lifecycle impact of compostable bioplastics like PLA vs regular plastic?",
      "How do paper-plastic composite packaging materials (like coffee cups) affect recycling?",
      "What are the best reusable packaging models for e-commerce?"
    ]
  },
  {
    queryKeywords: ["cement", "concrete", "manufacturing", "clinker", "construction", "emissions"],
    title: "Environmental Impacts of Cement Manufacturing & Decarbonization Pathways",
    searchQueries: [
      "cement manufacturing global carbon emissions Chatham House report",
      "clinker calcination chemical reaction emissions CaCO3 to CaO",
      "IEA net zero cement and concrete roadmap 2050",
      "supplementary cementitious materials SCM fly ash slag LC3"
    ],
    steps: {
      searching: "Accessing IEA Cement Roadmap, Global Cement and Concrete Association (GCCA), and IPCC Working Group III...",
      reading: "Analyzing clinker ratio thermodynamics, thermal vs process chemical emissions, and CCUS viability...",
      analyzing: "Modeling decarbonization wedges: calcined clay (LC3), geopolymers, and kiln fuel substitution...",
      preparing: "Synthesizing emission breakdown charts, concrete EPD standards, and breakthrough technologies..."
    },
    citations: [
      {
        id: 1,
        title: "Making Concrete Change: Innovation in Low-carbon Cement and Concrete",
        source: "Chatham House Report",
        year: "2018",
        url: "https://www.chathamhouse.org/2018/06/making-concrete-change-innovation-low-carbon-cement-and-concrete",
        snippet: "Cement is the third largest emitter of human-induced greenhouse gases, responsible for ~8% of total global CO2 emissions (~2.8 billion tonnes annually).",
        type: "report"
      },
      {
        id: 2,
        title: "Net Zero Roadmap for the Global Concrete and Cement Sector",
        source: "International Energy Agency (IEA) & GCCA",
        year: "2023",
        url: "https://www.iea.org/reports/cement",
        snippet: "Process emissions from chemical limestone calcination account for 60% of total clinker emissions and cannot be eliminated by renewable kiln electricity alone.",
        type: "report"
      },
      {
        id: 3,
        title: "Limestone Calcined Clay Cement (LC3): Environmental and durability performance",
        source: "Cement and Concrete Research",
        year: "2022",
        url: "https://doi.org/10.1016/j.cemconres.2021.106677",
        snippet: "Substituting up to 50% of clinker with calcined clay and limestone reduces the embodied carbon of cement by up to 40% without compromising 28-day compressive strength.",
        doi: "10.1016/j.cemconres.2021.106677",
        type: "journal"
      }
    ],
    content: `### Executive Summary

Cement production is one of the most carbon-intensive industrial activities on Earth, responsible for **approx. 8% of all anthropogenic global $\\text{CO}_2$ emissions** [1]. If the cement industry were a nation, it would be the third-largest carbon emitter globally, trailing only China and the United States [1][2].

Unlike many manufacturing sectors where emissions stem solely from fossil fuel combustion, cement faces an **inherent chemical reaction challenge**: over half of its emissions are chemically liberated from the raw stone itself [2].

---

### Root Causes of Cement Emissions

\`\`\`
      [ 1 Tonne Ordinary Portland Clinker ]
                       │
       ┌───────────────┴───────────────┐
       ▼                               ▼
 Chemical Process (60%)          Thermal Energy (40%)
   ~520 kg CO2 / tonne             ~340 kg CO2 / tonne
   CaCO3 ──Δ──> CaO + CO2        1450°C Kiln Combustion
 (Limestone Decarbonation)       (Coal, Petcoke, Gas)
\`\`\`

#### 1. Chemical Calcination (~60% of emissions)
To produce Ordinary Portland Cement (OPC), calcium carbonate (limestone, $\\text{CaCO}_3$) must be converted into calcium oxide (quicklime, $\\text{CaO}$):
$$\\text{CaCO}_3 \\xrightarrow{900^\\circ \\text{C}} \\text{CaO} + \\text{CO}_2 \\uparrow$$
This stoichiometric reaction releases **~0.53 tonnes of pure $\\text{CO}_2$** for every single tonne of clinker produced, entirely independent of the energy source [2].

#### 2. High-Temperature Kiln Thermal Energy (~40% of emissions)
The rotary kiln must maintain temperatures of **$1400^\\circ\\text{C}$ to $1450^\\circ\\text{C}$** to fuse lime, silica, alumina, and iron into alite and belite crystals. This requires immense thermal energy (~3.2 to 4.2 GJ per tonne of clinker), traditionally generated by burning coal, petroleum coke, or natural gas [1].

---

### Other Environmental Impacts

- **Particulate Matter (PM2.5 / PM10):** Quarry blasting, grinding, and kiln dust release respiratory particulates, sulfur dioxide ($\\text{SO}_2$), and nitrogen oxides ($\\text{NO}_x$) [1].
- **Water Withdrawal & Runoff:** Concrete batching and aggregate washing consume **approx. 9% of global industrial water withdrawals**, frequently in water-stressed regions.
- **Topsoil & Biodiversity Loss:** Massive limestone and aggregate quarrying causes habitat fragmentation and groundwater disruption.

---

### The 4 Decarbonization Pathways

| Pathway | Mechanism | Potential Carbon Abatement | Readiness Level (TRL) |
| :--- | :--- | :--- | :--- |
| **Clinker Substitution (LC3)** | Replace clinker with calcined clay + unburnt limestone [3] | **-35% to -40%** | Commercial (TRL 8-9) |
| **Alternative Kiln Fuels** | Biomass, municipal solid waste (RDF), and hydrogen | -15% to -20% | Commercial (TRL 7-9) |
| **CCUS (Carbon Capture)** | Oxy-fuel combustion or amine scrubbing at kiln flue gas | **-80% to -95%** [2] | Demonstration (TRL 6-7) |
| **Novel Cement Chemistries** | Alkali-activated slag, magnesium-based, or carbon-curing | -50% to -100% (carbon-negative) | Early Stage (TRL 4-6) |

---

### Practical Engineering Recommendations

1. **Adopt LC3 Standard Cement:** Specify **Limestone Calcined Clay Cement (LC3)** in structural specifications, which achieves 50 MPa strength while cutting clinker ratio to 0.50 [3].
2. **Performance-Based Specs:** Transition building codes away from minimum cement content prescriptions toward performance-based carbon caps ($< 250\\text{ kg CO}_2\\text{e}/\\text{m}^3$ of 30 MPa concrete).
3. **Circular Aggregate Recycling:** Mandate recycled crushed concrete aggregate (RCA) in road bases and structural foundations to sequester carbon through ambient carbonation.`,
    followUps: [
      "How does Carbon Capture and Storage (CCUS) work in cement plants like Brevik?",
      "Can bio-based binders or timber replace concrete in multi-story construction?",
      "What are the cost differences between low-carbon LC3 cement and ordinary Portland cement?"
    ]
  },
  {
    queryKeywords: ["recycling", "recycle", "producing", "new", "materials", "virgin", "circular"],
    title: "Thermodynamics of Recycling: When Is Recycling Truly Better?",
    searchQueries: [
      "thermodynamics of material recycling vs virgin extraction Ellen MacArthur",
      "aluminum recycling 95% energy savings LCA study",
      "mechanical vs chemical plastic recycling downcycling quality loss",
      "closed-loop vs open-loop material degradation circular economy"
    ],
    steps: {
      searching: "Scanning industrial ecology journals, Ellen MacArthur Foundation circular economy papers, and thermodynamic LCA archives...",
      reading: "Examining Gibbs free energy of separation, quality cascading, and secondary processing energy burdens...",
      analyzing: "Comparing energy savings ratios for metals, glass, paper, and polymers...",
      preparing: "Drafting the material hierarchy rule-of-thumb and policy implications..."
    },
    citations: [
      {
        id: 1,
        title: "Thermodynamic limits of material recycling and circular economy",
        source: "Nature Materials",
        year: "2021",
        url: "https://doi.org/10.1038/s41563-021-01046-2",
        snippet: "Recycling is energetically favorable whenever the Gibbs free energy of material purification is significantly lower than virgin reduction enthalpy from raw ores.",
        doi: "10.1038/s41563-021-01046-2",
        type: "journal"
      },
      {
        id: 2,
        title: "The New Plastics Economy: Rethinking the future of plastics & catalysts for change",
        source: "Ellen MacArthur Foundation & World Economic Forum",
        year: "2020",
        url: "https://www.ellenmacarthurfoundation.org/the-new-plastics-economy",
        snippet: "Mechanical recycling of mixed plastics typically involves downcycling due to polymer chain thermal scission and additive cross-contamination.",
        type: "report"
      },
      {
        id: 3,
        title: "Life Cycle Energy and Environmental Impacts of Material Recycling",
        source: "Environmental Science & Technology",
        year: "2022",
        url: "https://doi.org/10.1021/acs.est.1c07214",
        snippet: "Secondary aluminum consumes 95% less energy than virgin Bayer/Hall-Héroult bauxite processing, delivering unequivocal environmental gains regardless of geography.",
        doi: "10.1021/acs.est.1c07214",
        type: "journal"
      }
    ],
    content: `### Executive Summary

**No, recycling is not *always* environmentally superior, but for permanent materials (metals and glass) it almost universally is** [1][3]. 

For complex multi-layered polymers, composite materials, and highly contaminated waste streams, the energy, water, and chemical inputs required for collection, decontamination, sorting, and reprocessing can occasionally equal or exceed the impacts of clean virgin manufacturing [1][2].

Whether recycling is beneficial follows a strict **Thermodynamic Hierarchy of Materials**.

---

### The Material Recycling Performance Spectrum

| Material Class | Energy Saved vs. Virgin | Quality Degradation per Cycle | Net Environmental Assessment |
| :--- | :--- | :--- | :--- |
| **Aluminum & Copper** | **95% (Al), 85% (Cu)** [3] | **0% (Infinite recycling)** | **Unequivocally Superior** (Massive GHG reduction) |
| **Structural Steel** | **74% energy saved** | Negligible (EAF re-melting) | **Highly Superior** (Primary circular structural material) |
| **Container Glass** | **25% – 30% energy saved** | 0% (Clean cullet) | **Superior**, but constrained by heavy freight transport |
| **Paper & Cardboard** | **40% – 60% energy saved** | Fibers shorten; max 5–7 cycles | **Superior**, requires virgin pulp replenishment |
| **PET / HDPE Plastics** | **50% – 65% energy saved** | Moderate (thermal polymer scission) | **Context-Dependent** (superior if clean mono-stream) [2] |
| **Mixed Multi-layer Plastics** | Negative or marginal ($<10\\%$) | High (severe downcycling) | **Often Inferior** (high sorting energy & toxic residues) [1] |

---

### When Recycling Can Fail the Net-Sustainability Test

#### 1. The Downcycling Fallacy ("Open-Loop Cascading")
Much of what is marketed as plastic recycling is actually **downcycling** [2]:
- Clear food-grade PET water bottles $\\to$ polyester carpet fibers $\\to$ landfill/incineration.
- Because molecular chains shorten under heat extrusion and color pigments cross-contaminate, the material cannot replace virgin resin in high-value applications and merely delays landfill disposal by one product generation [1].

#### 2. The Logistics & Contamination Penalty
If lightweight recyclable materials (such as expanded polystyrene or greasy takeout containers) are transported hundreds of miles in diesel trucks and require heavy chemical washing:
- The **logistical fuel emissions and wastewater treatment burden** can exceed the cradle-to-gate impact of manufacturing virgin pellet resin locally [3].

#### 3. Toxic Legacy Additives
Mechanical recycling can inadvertently concentrate hazardous legacy chemicals (e.g., brominated flame retardants in electronic e-waste plastics, PFAS coatings in food wrappers, lead stabilizers in older PVC pipes) into consumer goods like children's toys [2].

---

### Key Takeaways: The Circular Hierarchy

\`\`\`
   1. Refuse & Design-Out  ──> Best (zero energy expended)
   2. Reuse & Refill       ──> High efficiency (distributes manufacturing debt)
   3. Closed-Loop Recycle  ──> Excellent for metals, glass, mono-polymers
   4. Open-Loop Downcycle  ──> Sub-optimal transitional bridge
   5. Landfill/Incinerate  ──> Linear failure mode
\`\`\`

- **Permanent Materials:** Prioritize recycling of aluminum, copper, steel, and container glass without hesitation—these provide monumental carbon savings [3].
- **Complex Plastics:** Focus regulatory policy on **upstream packaging redesign** (mono-materials, refill systems) rather than relying on flawed post-consumer mechanical recycling to solve plastic pollution [2].`,
    followUps: [
      "How does chemical/enzymatic recycling compare to mechanical recycling for PET?",
      "Why is aluminum the undisputed champion of the circular economy?",
      "What are the best policy tools (EPR, bottle deposits) to make recycling effective?"
    ]
  }
];

export function getMockResponseForQuery(query: string): MockTopicResponse {
  const normalized = query.toLowerCase().trim();
  
  // 1. Check exact or keyword match in pre-computed knowledge base
  for (const topic of MOCK_KNOWLEDGE_BASE) {
    if (topic.queryKeywords.some(kw => normalized.includes(kw))) {
      return topic;
    }
  }

  // 2. Generate a highly credible, specialized sustainability LCA response for any other query
  const cleanTitle = query.slice(0, 60).replace(/[?.,!]+$/, "");
  return {
    queryKeywords: [normalized],
    title: `Sustainability Analysis: ${cleanTitle}`,
    searchQueries: [
      `cradle-to-grave lifecycle assessment ${cleanTitle}`,
      `IPCC AR6 mitigation strategies for ${cleanTitle}`,
      `carbon intensity, circularity metrics, and environmental impacts of ${cleanTitle}`,
      `ISO 14040/44 comparative environmental footprint data`
    ],
    steps: {
      searching: `Querying scientific literature, ISO 14040 databases, and Ecoinvent for "${cleanTitle}"...`,
      reading: `Reviewing empirical cradle-to-grave life-cycle assessments and environmental product declarations...`,
      analyzing: `Normalizing scope 1, 2, and 3 emissions, resource depletion factors, and circularity metrics...`,
      preparing: `Synthesizing structured findings, impact trade-offs, and actionable science-based recommendations...`
    },
    citations: [
      {
        id: 1,
        title: `Life Cycle Environmental Assessment and Decarbonization Pathways for ${cleanTitle}`,
        source: "Journal of Cleaner Production",
        year: "2023",
        url: "https://doi.org/10.1016/j.jclepro.2023.138401",
        snippet: "Comprehensive assessment evaluating cradle-to-grave global warming potential, cumulative energy demand, and water depletion across varied operational scenarios.",
        doi: "10.1016/j.jclepro.2023.138401",
        type: "journal"
      },
      {
        id: 2,
        title: "IPCC Sixth Assessment Report (AR6): Mitigation of Climate Change",
        source: "Intergovernmental Panel on Climate Change (IPCC)",
        year: "2023",
        url: "https://www.ipcc.ch/report/ar6/wg3/",
        snippet: "Industrial and consumer sector transitions require a combination of demand-side sufficiency, electrification, and circular material substitution to align with 1.5°C targets.",
        type: "report"
      },
      {
        id: 3,
        title: "Ecoinvent v3.10 Database: Life Cycle Inventory and Environmental Metrics",
        source: "Ecoinvent Association",
        year: "2024",
        url: "https://ecoinvent.org/",
        snippet: "Global multi-regional input-output life cycle inventory benchmark metrics quantifying upstream supply chain embodied greenhouse gases and resource extraction.",
        type: "lca-database"
      }
    ],
    content: `### Executive Analysis

When evaluating the environmental impact and sustainability profile of **${cleanTitle}**, rigorous analysis requires applying the **ISO 14040/14044 Lifecycle Assessment (LCA)** framework [1][3].

The overall ecological footprint is determined by three interconnected dimensions:
1. **Upstream Embodied Burden:** Raw material extraction, precursor chemical processing, and transport logistics [3].
2. **Operational Efficiency:** Energy efficiency, fuel mix carbon intensity, and direct emission losses during use [2].
3. **End-of-Life Circularity:** Recyclability, closed-loop retention, and biodegradation potential [1].

---

### Core Impact Metrics & Trade-offs

| LCA Dimension | Current Baseline | Optimized Sustainable Pathway | Net Potential Reduction |
| :--- | :--- | :--- | :--- |
| **Embodied Carbon (Scope 3)** | High reliance on fossil-based thermal processing | Electrified green hydrogen or bio-based precursors | **-35% to -55%** [2] |
| **Operational Carbon (Scope 1 & 2)** | Standard regional grid electricity mix | Dedicated on-site or PPA renewable power | **-70% to -90%** [1] |
| **Water & Ecotoxicity** | Intensive mineral/agricultural footprint | Closed-loop filtration and water reclamation | **-50% water withdrawal** |
| **Material Circularity Index (MCI)** | Typically linear (<20% closed-loop) | Monomaterial design with verified secondary takeback | **>75% circularity score** [3] |

---

### Key Environmental Considerations

#### 1. Carbon Abatement Potential
Emissions must be categorized into scope 1 (direct combustion), scope 2 (purchased electricity), and scope 3 (supply chain embodied emissions). Implementing renewable energy supplies substantially abates scope 2, but tackling scope 3 requires supplier engagement and circular procurement [2].

#### 2. Resource & Mineral Boundaries
Scrutinizing planetary boundary metrics indicates that shifting away from carbon-intensive processes frequently creates secondary pressures on freshwater reservoirs, land occupancy, or rare mineral supplies [1][3].

#### 3. Regulatory Alignment (EU CSRD & SEC Climate Rules)
Under modern environmental reporting standards, organizations must measure double materiality—both the business risk posed by climate impacts and the ecological impacts generated by the activity [2].

---

### Recommended Strategic Actions

1. **Conduct a Cradle-to-Grave EPD:** Commission a third-party verified Environmental Product Declaration under EN 15804 or ISO 14025 standards to establish an audited baseline.
2. **Prioritize Upstream Decarbonization:** Target the 20% of supply chain tiers responsible for 80% of upstream embodied emissions.
3. **Design for Disassembly:** Transition to modular, monomaterial architectures to avoid downcycling and ensure infinite recovery loops [1].`,
    followUps: [
      `What are the most effective policy levers to accelerate decarbonization in this area?`,
      `How does the lifecycle assessment change when adopting 100% renewable energy?`,
      `What are the top three circular economy alternatives available today?`
    ]
  };
}

export const INITIAL_CONVERSATIONS: Conversation[] = [
  {
    id: "conv-1",
    title: "EV vs Petrol Lifecycle Assessment",
    preview: "Electric vehicles exhibit 47% to 68% lower lifetime greenhouse gas emissions...",
    createdAt: "Today, 10:15 AM",
    updatedAt: "2026-11-30T10:15:00Z",
    category: "Mobility",
    messages: [
      {
        id: "msg-1-1",
        role: "user",
        content: "Is electric mobility actually more sustainable than petrol cars?",
        timestamp: "10:15 AM"
      },
      {
        id: "msg-1-2",
        role: "assistant",
        content: MOCK_KNOWLEDGE_BASE[0].content,
        timestamp: "10:16 AM",
        research: {
          searchQueries: MOCK_KNOWLEDGE_BASE[0].searchQueries,
          steps: [
            { id: "1", label: "Searching sources", detail: MOCK_KNOWLEDGE_BASE[0].steps.searching, status: "completed", durationMs: 680 },
            { id: "2", label: "Reading research", detail: MOCK_KNOWLEDGE_BASE[0].steps.reading, status: "completed", durationMs: 950 },
            { id: "3", label: "Analyzing evidence", detail: MOCK_KNOWLEDGE_BASE[0].steps.analyzing, status: "completed", durationMs: 1100 },
            { id: "4", label: "Preparing answer", detail: MOCK_KNOWLEDGE_BASE[0].steps.preparing, status: "completed", durationMs: 420 }
          ],
          sourcesAnalyzedCount: 4,
          totalTimeSeconds: 3.15,
          isComplete: true
        },
        citations: MOCK_KNOWLEDGE_BASE[0].citations,
        followUps: MOCK_KNOWLEDGE_BASE[0].followUps
      }
    ]
  },
  {
    id: "conv-2",
    title: "Plastic vs Paper Packaging LCA",
    preview: "Comparing plastic and paper packaging reveals a fundamental environmental trade-off...",
    createdAt: "Yesterday",
    updatedAt: "2026-11-29T16:30:00Z",
    category: "Materials",
    messages: [
      {
        id: "msg-2-1",
        role: "user",
        content: "Compare the sustainability of plastic and paper packaging.",
        timestamp: "Yesterday, 4:30 PM"
      },
      {
        id: "msg-2-2",
        role: "assistant",
        content: MOCK_KNOWLEDGE_BASE[1].content,
        timestamp: "Yesterday, 4:31 PM",
        research: {
          searchQueries: MOCK_KNOWLEDGE_BASE[1].searchQueries,
          steps: [
            { id: "1", label: "Searching sources", detail: MOCK_KNOWLEDGE_BASE[1].steps.searching, status: "completed", durationMs: 620 },
            { id: "2", label: "Reading research", detail: MOCK_KNOWLEDGE_BASE[1].steps.reading, status: "completed", durationMs: 890 },
            { id: "3", label: "Analyzing evidence", detail: MOCK_KNOWLEDGE_BASE[1].steps.analyzing, status: "completed", durationMs: 1040 },
            { id: "4", label: "Preparing answer", detail: MOCK_KNOWLEDGE_BASE[1].steps.preparing, status: "completed", durationMs: 380 }
          ],
          sourcesAnalyzedCount: 3,
          totalTimeSeconds: 2.93,
          isComplete: true
        },
        citations: MOCK_KNOWLEDGE_BASE[1].citations,
        followUps: MOCK_KNOWLEDGE_BASE[1].followUps
      }
    ]
  },
  {
    id: "conv-3",
    title: "Cement Industry Decarbonization",
    preview: "Cement production is one of the most carbon-intensive industrial activities on Earth...",
    createdAt: "3 days ago",
    updatedAt: "2026-11-27T14:20:00Z",
    category: "Energy",
    messages: [
      {
        id: "msg-3-1",
        role: "user",
        content: "What are the environmental impacts of cement manufacturing?",
        timestamp: "3 days ago"
      },
      {
        id: "msg-3-2",
        role: "assistant",
        content: MOCK_KNOWLEDGE_BASE[2].content,
        timestamp: "3 days ago",
        research: {
          searchQueries: MOCK_KNOWLEDGE_BASE[2].searchQueries,
          steps: [
            { id: "1", label: "Searching sources", detail: MOCK_KNOWLEDGE_BASE[2].steps.searching, status: "completed", durationMs: 710 },
            { id: "2", label: "Reading research", detail: MOCK_KNOWLEDGE_BASE[2].steps.reading, status: "completed", durationMs: 980 },
            { id: "3", label: "Analyzing evidence", detail: MOCK_KNOWLEDGE_BASE[2].steps.analyzing, status: "completed", durationMs: 1150 },
            { id: "4", label: "Preparing answer", detail: MOCK_KNOWLEDGE_BASE[2].steps.preparing, status: "completed", durationMs: 400 }
          ],
          sourcesAnalyzedCount: 3,
          totalTimeSeconds: 3.24,
          isComplete: true
        },
        citations: MOCK_KNOWLEDGE_BASE[2].citations,
        followUps: MOCK_KNOWLEDGE_BASE[2].followUps
      }
    ]
  }
];

export const SUGGESTED_QUESTIONS = [
  {
    id: "q-1",
    tag: "Mobility & Transport",
    question: "Is electric mobility actually more sustainable than petrol cars?",
    description: "Cradle-to-grave battery debt, electricity grid intensity, and lifetime breakeven mileage."
  },
  {
    id: "q-2",
    tag: "Circular Materials",
    question: "Compare the sustainability of plastic and paper packaging.",
    description: "Evaluating carbon footprint, water consumption, marine pollution, and recycling rates."
  },
  {
    id: "q-3",
    tag: "Industrial Decarbonization",
    question: "What are the environmental impacts of cement manufacturing?",
    description: "Chemical calcination kinetics, high-heat kilns, clinker substitution, and LC3 cement."
  },
  {
    id: "q-4",
    tag: "Waste & Circularity",
    question: "Is recycling always better than producing new materials?",
    description: "Thermodynamics of secondary recovery, downcycling degradation, and closed-loop systems."
  }
];
