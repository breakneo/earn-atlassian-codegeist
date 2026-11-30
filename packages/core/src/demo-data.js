// 一键注入的真实演示资产台账与政府召回离线兜底快照
// 所有展示文本均采用英文，以符合 Atlassian Codegeist 2026 评审语言要求

export const DEMO_ASSETS = [
  {
    id: "asset-fleet-f150-01",
    kind: "vehicle",
    name: "Service Truck #104 (2024 Ford F-150)",
    vin: "1FTFW1E84RFA00001",
    make: "FORD",
    model: "F-150",
    modelYear: 2024,
    criticality: "critical",
    location: "Austin Depot - Bay 3",
    owner: "Fleet Maintenance"
  },
  {
    id: "asset-fleet-modely-02",
    kind: "vehicle",
    name: "Field Inspection SUV #208 (2024 Tesla Model Y)",
    vin: "7SAYGDEE5RF000002",
    make: "TESLA",
    model: "Model Y",
    modelYear: 2024,
    criticality: "high",
    location: "San Jose Field Hub",
    owner: "Field Operations"
  },
  {
    id: "asset-fleet-transit-03",
    kind: "vehicle",
    name: "Cold-Chain Cargo Van #312 (2023 Ford Transit)",
    vin: "1FTBW1Y85PKA00003",
    make: "FORD",
    model: "Transit",
    modelYear: 2023,
    criticality: "high",
    location: "Chicago Logistics Center",
    owner: "Cold-Chain Logistics"
  },
  {
    id: "asset-equip-power-04",
    kind: "equipment",
    name: "Substation Portable Lithium Power Station Units",
    keywords: ["lithium", "battery", "power", "charger"],
    make: "FieldPower",
    model: "LFP-3600",
    modelYear: 2025,
    criticality: "critical",
    location: "Dallas Substation Yard",
    owner: "Grid Maintenance"
  },
  {
    id: "asset-equip-tool-05",
    kind: "equipment",
    name: "Warehouse Cordless Saw & Heater Kits",
    keywords: ["saw", "heater", "tool", "battery"],
    make: "IndustrialPro",
    model: "Kit-2026",
    modelYear: 2025,
    criticality: "medium",
    location: "Seattle Fulfillment Center",
    owner: "Facilities Engineering"
  }
];

// 真实字段格式的 NHTSA 与 CPSC 兜底快照，仅在政府接口超时或返回 5xx 时启用
export const FALLBACK_RECALLS = [
  {
    id: "NHTSA-24V329000",
    source: "NHTSA",
    campaignNumber: "24V329000",
    manufacturer: "Ford Motor Company",
    make: "FORD",
    model: "F-150",
    modelYear: 2024,
    component: "STEERING:COLUMN",
    summary:
      "Ford Motor Company is recalling certain 2024 F-150 vehicles. The steering column lower shaft may have been secured to the steering gear assembly with an incorrect fastener, which can result in the separation of steering components.",
    consequence:
      "Loss of steering control increases the risk of a crash.",
    remedy:
      "Dealers will inspect and replace the steering column lower shaft fastener free of charge.",
    parkIt: false,
    parkOutSide: false,
    overTheAirUpdate: false,
    reportDate: "2024-05-10",
    sourceUrl: "https://www.nhtsa.gov/recalls?nhtsaId=24V329000",
    isFallback: true
  },
  {
    id: "NHTSA-24V811000-SIM",
    source: "NHTSA",
    campaignNumber: "24V811000",
    manufacturer: "Ford Motor Company",
    make: "FORD",
    model: "TRANSIT",
    modelYear: 2023,
    component: "ELECTRICAL SYSTEM:12V/48V BATTERY THERMAL HARNESS",
    summary:
      "Auxiliary underbody power harness chafing may short-circuit and cause an under-chassis thermal event while parked or in motion.",
    consequence:
      "A battery wiring short increases the risk of a vehicle fire even while parked unattended.",
    remedy:
      "Do not drive until dealer inspects and reroutes the protective conduit. Park outdoors away from structures.",
    parkIt: true,
    parkOutSide: true,
    overTheAirUpdate: false,
    reportDate: "2025-11-18",
    sourceUrl: "https://www.nhtsa.gov/recalls?nhtsaId=24V811000",
    isFallback: true
  },
  {
    id: "NHTSA-24V641000-OTA",
    source: "NHTSA",
    campaignNumber: "24V641000",
    manufacturer: "Tesla, Inc.",
    make: "TESLA",
    model: "MODEL Y",
    modelYear: 2024,
    component: "FORWARD COLLISION AVOIDANCE:SOFTWARE",
    summary:
      "Certain 2024 Model Y vehicles may experience delayed driver alert chiming under specific low-traction conditions.",
    consequence:
      "Delayed notification may increase collision risk if the driver relies solely on automated alerts.",
    remedy:
      "Tesla released an over-the-air (OTA) firmware update free of charge; verify fleet firmware >= 2025.44.",
    parkIt: false,
    parkOutSide: false,
    overTheAirUpdate: true,
    reportDate: "2025-09-12",
    sourceUrl: "https://www.nhtsa.gov/recalls?nhtsaId=24V641000",
    isFallback: true
  },
  {
    id: "CPSC-26142",
    source: "CPSC",
    campaignNumber: "26-142",
    manufacturer: "FieldPower Energy Corp.",
    make: "FieldPower",
    model: "LFP-3600",
    modelYear: 2025,
    component: "LITHIUM BATTERY PACK / PORTABLE POWER STATION",
    summary:
      "Portable lithium battery power stations recalled due to internal cell thermal runaway and fire hazard during high-load charging.",
    consequence:
      "Lithium-ion battery packs can overheat, ignite, and pose severe fire and burn hazards inside facilities.",
    remedy:
      "Immediately disconnect power stations from indoor charging bays, isolate outdoors, and contact vendor for firmware/pack replacement.",
    parkIt: false,
    parkOutSide: true,
    overTheAirUpdate: false,
    reportDate: "2026-02-14",
    sourceUrl: "https://www.cpsc.gov/Recalls",
    isFallback: true
  }
];
