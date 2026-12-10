import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import * as THREE from 'three';
import {
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  Send,
  AlertTriangle,
  CheckCircle2,
  Sliders,
  Activity,
  Cpu,
  Camera,
  Plus,
  Key,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  X,
  Layers,
  Zap,
  Clock,
  TrendingUp,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

interface DomainBlueprint {
  id: string;
  name: string;
  subtitle: string;
  deskLabel: string;
  entityLabel: string;
  defaultPrompt: string;
  arrivalRatePerHour: number;
  avgServiceTimeSec: number;
  deskCount: number;
  slaThresholdSec: number;
  accent: string;
  beltPrimary: string;
  beltPriority: string;
  floorColor: string;
  wallColor: string;
  boardTitle: string;
  boardRows: string[][];
}

interface DeskItem {
  id: number;
  x: number;
  status: 'open' | 'closed';
  assignedEntity: number | null;
  serviceRemainingSec: number;
}

interface Waypoint {
  x: number;
  z: number;
}

interface SimEntity {
  id: number;
  state: 'approaching' | 'queued' | 'walking_to_desk' | 'at_desk' | 'exiting';
  s: number;
  x: number;
  z: number;
  facingY: number;
  arrivalTimeSec: number;
  deskId: number | null;
  waypoints: Waypoint[];
  walkPhase: number;
  isMoving: boolean;
  seed: number;
}

interface QueueModelMetrics {
  regime: string;
  lambdaPerMin: number;
  muPerMin: number;
  offeredLoad: number;
  rho: number;
  stable: boolean;
  probWaitPct: number;
  analyticalWaitSec: number | null;
  analyticalQueueLen: number | null;
}

interface SimMetrics {
  simTimeSec: number;
  queueLength: number;
  avgWaitSec: number;
  throughputPerHour: number;
  openDesks: number;
  totalDesks: number;
  busyDesks: number;
  utilizationPct: number;
  maxCapacityPerHour: number;
  arrivalRatePerHour: number;
  avgServiceTimeSec: number;
  totalServed: number;
  slaThresholdSec: number;
  deskStatuses: ('open' | 'closed')[];
  queueRegime: string;
  queueModel: QueueModelMetrics;
}

interface HistoryPoint {
  t: string;
  wait: number;
  queue: number;
  throughput: number;
}

interface AnalysisReport {
  severity: 'healthy' | 'warning' | 'critical';
  headline: string;
  recommendation: string;
  demandRatio: number;
  suggestedDesks: number;
  fixPatch: Record<string, any>;
  source?: string;
}

interface AiTrace {
  flow: string;
  source: string;
  input: any;
  output: any;
}

const OPENROUTER_MODELS = [
  { label: 'OpenRouter Free Auto-Router (Recommended)', value: 'openrouter/free' },
  { label: 'Gemma 4 26B MoE (Free)', value: 'google/gemma-4-26b-a4b-it:free' },
  { label: 'Gemma 4 31B (Free)', value: 'google/gemma-4-31b-it:free' },
  { label: 'Nemotron 3.5 Lightning (Free)', value: 'nvidia/nemotron-3.5-lightning:free' },
  { label: 'GPT-4o Mini (Paid / Fast)', value: 'openai/gpt-4o-mini' },
];

const DOMAIN_BLUEPRINTS: Record<string, DomainBlueprint> = {
  airport: {
    id: 'airport',
    name: 'International Departure Hall',
    subtitle: 'Check-In & Baggage Drop',
    deskLabel: 'Counter',
    entityLabel: 'Passengers',
    defaultPrompt: 'International airport departure hall with 6 check-in counters, 540 passengers per hour, and 36-second average check-in time.',
    arrivalRatePerHour: 540,
    avgServiceTimeSec: 36,
    deskCount: 6,
    slaThresholdSec: 120,
    accent: '#2563eb',
    beltPrimary: '#1d4ed8',
    beltPriority: '#db2777',
    floorColor: '#eef2f6',
    wallColor: '#e2e8f0',
    boardTitle: 'INTERNATIONAL DEPARTURE HALL',
    boardRows: [
      ['LH 904', 'FRANKFURT', 'GATE B12', 'BOARDING'],
      ['BA 412', 'LONDON LHR', 'GATE A06', 'CHECK-IN'],
      ['AF 118', 'PARIS CDG', 'GATE C09', 'ON TIME'],
      ['SQ 305', 'SINGAPORE', 'GATE D02', 'OPEN'],
    ],
  },
  railway: {
    id: 'railway',
    name: 'Central Metro Concourse',
    subtitle: 'Automated Faregates & Ticketing',
    deskLabel: 'Gate',
    entityLabel: 'Commuters',
    defaultPrompt: 'Busy central railway station concourse with 7 faregates, 720 commuters per hour, and 22-second average gate transit.',
    arrivalRatePerHour: 720,
    avgServiceTimeSec: 22,
    deskCount: 7,
    slaThresholdSec: 90,
    accent: '#0d9488',
    beltPrimary: '#0f766e',
    beltPriority: '#f59e0b',
    floorColor: '#e5e7eb',
    wallColor: '#d6d3d1',
    boardTitle: 'CENTRAL STATION — DEPARTURES',
    boardRows: [
      ['EXP 104', 'PLATFORM 02', '08:15', 'BOARDING'],
      ['MET 228', 'PLATFORM 05', '08:22', 'ON TIME'],
      ['IC  409', 'PLATFORM 01', '08:30', 'APPROACH'],
      ['REG 512', 'PLATFORM 07', '08:40', 'SCHEDULED'],
    ],
  },
  hospital: {
    id: 'hospital',
    name: 'Emergency Triage Wing',
    subtitle: 'Clinical Intake & Assessment',
    deskLabel: 'Pod',
    entityLabel: 'Patients',
    defaultPrompt: 'Hospital emergency triage wing with 5 intake pods, 360 patients per hour, and 48-second average clinical intake.',
    arrivalRatePerHour: 360,
    avgServiceTimeSec: 48,
    deskCount: 5,
    slaThresholdSec: 150,
    accent: '#0891b2',
    beltPrimary: '#0e7490',
    beltPriority: '#ef4444',
    floorColor: '#f0fdfa',
    wallColor: '#e2e8f0',
    boardTitle: 'EMERGENCY TRIAGE STATUS',
    boardRows: [
      ['ZONE A', 'ACUTE INTAKE', 'PODS 1-3', 'ACTIVE'],
      ['ZONE B', 'FAST TRACK', 'PODS 4-6', 'OPEN'],
      ['LAB 02', 'DIAGNOSTICS', 'LEVEL 2', 'READY'],
      ['RAD 01', 'IMAGING BAY', 'WING B', 'NORMAL'],
    ],
  },
  warehouse: {
    id: 'warehouse',
    name: 'Regional Fulfillment Hub',
    subtitle: 'Parcel Induction & Dispatch',
    deskLabel: 'Station',
    entityLabel: 'Operators',
    defaultPrompt: 'High-volume fulfillment warehouse with 6 packing stations, 480 parcel operators per hour, and 40-second scan & pack cycle.',
    arrivalRatePerHour: 480,
    avgServiceTimeSec: 40,
    deskCount: 6,
    slaThresholdSec: 120,
    accent: '#d97706',
    beltPrimary: '#f59e0b',
    beltPriority: '#1e293b',
    floorColor: '#cbd5e1',
    wallColor: '#94a3b8',
    boardTitle: 'FULFILLMENT DISPATCH BAY 04',
    boardRows: [
      ['DOCK 01', 'EXPRESS AIR', 'WAVE 14', 'LOADING'],
      ['DOCK 02', 'NORTH HUB', 'WAVE 15', 'ACTIVE'],
      ['DOCK 03', 'PRIME SORT', 'WAVE 16', 'STAGING'],
      ['DOCK 04', 'FREIGHT OUT', 'WAVE 17', 'OPEN'],
    ],
  },
};

const CAMERA_PRESETS = {
  isometric: {
    label: 'Isometric',
    theta: 0.52,
    phi: 1.06,
    radius: 22.5,
    target: [0, 1.1, -0.8] as [number, number, number],
  },
  concourse: {
    label: 'Concourse',
    theta: -0.62,
    phi: 1.24,
    radius: 17.5,
    target: [0.5, 1.3, -2.5] as [number, number, number],
  },
  closeup: {
    label: 'Station Close-Up',
    theta: 0.25,
    phi: 1.28,
    radius: 12.2,
    target: [-1.5, 1.35, -5.8] as [number, number, number],
  },
  topdown: {
    label: 'Top-Down Plan',
    theta: 0.0,
    phi: 0.08,
    radius: 25.5,
    target: [0, 0, -0.5] as [number, number, number],
  },
};

const SERPENTINE_GRID = {
  xMin: -6.4,
  xMax: 6.4,
  zFront: -2.8,
  zBack: 5.2,
  aislesZ: [4.2, 2.2, 0.2, -1.8],
  turnRightX: 5.2,
  turnLeftX: -5.2,
  entryX: -5.2,
  entryZ: 7.4,
  queueStartX: -5.2,
  queueStartZ: 4.2,
  queueEndX: -5.2,
  queueEndZ: -1.8,
  apronZ: -4.2,
  deskFrontZ: -5.85,
  deskZ: -7.4,
  exitX: 10.6,
  exitZ: -4.6,
  exitFarZ: -11.5,
  spacing: 1.14,
};

function buildSerpentinePolyline() {
  const pts: Waypoint[] = [];
  const addArc = (cx: number, cz: number, r: number, startAngle: number, endAngle: number, steps = 8) => {
    for (let i = 0; i <= steps; i++) {
      const a = startAngle + ((endAngle - startAngle) * i) / steps;
      pts.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r });
    }
  };

  pts.push({ x: SERPENTINE_GRID.queueStartX, z: 4.2 });
  pts.push({ x: 4.2, z: 4.2 });
  addArc(4.2, 3.2, 1.0, Math.PI / 2, -Math.PI / 2, 8);
  pts.push({ x: -4.2, z: 2.2 });
  addArc(-4.2, 1.2, 1.0, Math.PI / 2, (3 * Math.PI) / 2, 8);
  pts.push({ x: 4.2, z: 0.2 });
  addArc(4.2, -0.8, 1.0, Math.PI / 2, -Math.PI / 2, 8);
  pts.push({ x: SERPENTINE_GRID.queueEndX, z: -1.8 });

  const segs: {
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    dx: number;
    dz: number;
    len: number;
    startS: number;
    endS: number;
    angle: number;
  }[] = [];
  let totalLen = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dz = pts[i + 1].z - pts[i].z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    segs.push({
      x0: pts[i].x,
      z0: pts[i].z,
      x1: pts[i + 1].x,
      z1: pts[i + 1].z,
      dx,
      dz,
      len,
      startS: totalLen,
      endS: totalLen + len,
      angle: Math.atan2(dx, dz),
    });
    totalLen += len;
  }
  return { segs, totalLen };
}

const SERPENTINE_PATH = buildSerpentinePolyline();

function sampleSerpentine(s: number) {
  const clamped = Math.max(0, Math.min(SERPENTINE_PATH.totalLen, s));
  for (let i = 0; i < SERPENTINE_PATH.segs.length; i++) {
    const seg = SERPENTINE_PATH.segs[i];
    if (clamped <= seg.endS || i === SERPENTINE_PATH.segs.length - 1) {
      const t = seg.len > 0 ? (clamped - seg.startS) / seg.len : 0;
      return {
        x: seg.x0 + seg.dx * t,
        z: seg.z0 + seg.dz * t,
        angle: seg.angle,
      };
    }
  }
  return { x: SERPENTINE_GRID.queueStartX, z: SERPENTINE_GRID.queueStartZ, angle: Math.PI / 2 };
}

function getOverflowSlot(index: number): Waypoint {
  if (index < 4) {
    return {
      x: SERPENTINE_GRID.queueStartX,
      z: 5.45 + index * SERPENTINE_GRID.spacing,
    };
  }
  const offset = index - 4;
  const cols = 10;
  const row = Math.floor(offset / cols);
  const col = offset % cols;
  const x =
    row % 2 === 0
      ? SERPENTINE_GRID.queueStartX + col * SERPENTINE_GRID.spacing
      : SERPENTINE_GRID.queueStartX + (cols - 1 - col) * SERPENTINE_GRID.spacing;
  const z = 5.45 + 4 * SERPENTINE_GRID.spacing + row * SERPENTINE_GRID.spacing;
  return { x, z };
}

function computeDeskPositions(count: number): number[] {
  const clamped = Math.max(2, Math.min(24, count));
  const spacing = clamped <= 6 ? 2.55 : clamped <= 10 ? 2.15 : clamped <= 16 ? 1.95 : 1.85;
  const totalWidth = (clamped - 1) * spacing;
  const startX = -totalWidth / 2;
  const arr: number[] = [];
  for (let i = 0; i < clamped; i++) {
    arr.push(startX + i * spacing);
  }
  return arr;
}

function computeQueueingModel(
  arrivalRatePerHour: number,
  avgServiceTimeSec: number,
  openDesks: number,
  regime = 'M/M/c'
): QueueModelMetrics {
  const lambda = arrivalRatePerHour / 3600;
  const mu = 1 / Math.max(1, avgServiceTimeSec);
  const c = Math.max(0, openDesks);
  const offeredLoad = lambda / mu;
  const rho = c > 0 ? offeredLoad / c : Infinity;
  const cs2 = regime === 'M/D/c' ? 0 : regime === 'M/E2/c' ? 0.5 : 1.0;

  if (c === 0 || rho >= 1) {
    return {
      regime,
      lambdaPerMin: Number((lambda * 60).toFixed(1)),
      muPerMin: Number((mu * 60).toFixed(2)),
      offeredLoad: Number(offeredLoad.toFixed(2)),
      rho: c > 0 ? Number(rho.toFixed(2)) : 9.99,
      stable: false,
      probWaitPct: 100,
      analyticalWaitSec: null,
      analyticalQueueLen: null,
    };
  }

  let sumTerms = 1;
  let term = 1;
  for (let k = 1; k < c; k++) {
    term *= offeredLoad / k;
    sumTerms += term;
  }
  const termC = term * (offeredLoad / c);
  const tail = termC / (1 - rho);
  const p0 = 1 / (sumTerms + tail);
  const probWait = Math.min(1, Math.max(0, tail * p0));
  const mmcWq = probWait / (c * mu - lambda);
  const wq = mmcWq * ((1 + cs2) / 2);
  const lq = lambda * wq;

  return {
    regime,
    lambdaPerMin: Number((lambda * 60).toFixed(1)),
    muPerMin: Number((mu * 60).toFixed(2)),
    offeredLoad: Number(offeredLoad.toFixed(2)),
    rho: Number(rho.toFixed(2)),
    stable: true,
    probWaitPct: Math.round(probWait * 100),
    analyticalWaitSec: Math.round(wq),
    analyticalQueueLen: Number(lq.toFixed(1)),
  };
}

class WorldSimEngine {
  domainId = 'airport';
  arrivalRatePerHour = 540;
  avgServiceTimeSec = 36;
  slaThresholdSec = 120;
  queueRegime = 'M/M/c';
  simTimeSec = 0;
  nextEntityId = 1;
  nextArrivalInSec = 1;
  entities: SimEntity[] = [];
  recentWaits: number[] = [];
  recentCompletions: number[] = [];
  totalServed = 0;
  history: HistoryPoint[] = [];
  lastHistoryMark = -10;
  desks: DeskItem[] = [];

  constructor(config: Partial<DomainBlueprint> & { deskStatuses?: ('open' | 'closed')[]; queueRegime?: string }) {
    this.loadConfig(config);
  }

  loadConfig(config: Partial<DomainBlueprint> & { deskStatuses?: ('open' | 'closed')[]; queueRegime?: string }) {
    this.domainId = config.id || 'airport';
    this.arrivalRatePerHour = Math.max(60, Math.min(7000, config.arrivalRatePerHour || 540));
    this.avgServiceTimeSec = Math.max(6, Math.min(120, config.avgServiceTimeSec || 36));
    this.slaThresholdSec = config.slaThresholdSec || 120;
    this.queueRegime = config.queueRegime || 'M/M/c';
    this.simTimeSec = 0;
    this.nextEntityId = 1;
    this.nextArrivalInSec = this.sampleInterArrival();
    this.entities = [];
    this.recentWaits = [];
    this.recentCompletions = [];
    this.totalServed = 0;
    this.history = [];
    this.lastHistoryMark = -10;

    const count = Math.max(2, Math.min(24, config.deskCount || 6));
    const xs = computeDeskPositions(count);
    this.desks = xs.map((x, idx) => ({
      id: idx + 1,
      x,
      status: config.deskStatuses && config.deskStatuses[idx] ? config.deskStatuses[idx] : 'open',
      assignedEntity: null,
      serviceRemainingSec: 0,
    }));

    this.seedInitialCrowd();
  }

  sampleInterArrival(): number {
    const ratePerSec = Math.max(0.01, this.arrivalRatePerHour / 3600);
    return -Math.log(Math.max(1e-6, Math.random())) / ratePerSec;
  }

  sampleServiceTime(): number {
    const mean = this.avgServiceTimeSec;
    if (this.queueRegime === 'M/D/c') {
      return mean;
    }
    if (this.queueRegime === 'M/E2/c') {
      const e2 = (-Math.log(Math.max(1e-6, Math.random())) - Math.log(Math.max(1e-6, Math.random()))) * (mean / 2);
      return Math.max(3, Math.min(mean * 3.2, e2));
    }
    const exp = -Math.log(Math.max(1e-6, Math.random())) * mean;
    return Math.max(3, Math.min(mean * 3.5, exp));
  }

  seedInitialCrowd() {
    const initialCount = Math.min(16, Math.max(6, Math.round(this.arrivalRatePerHour / 55)));
    for (let i = 0; i < initialCount; i++) {
      const s = Math.max(0.5, SERPENTINE_PATH.totalLen - 1.2 - i * SERPENTINE_GRID.spacing * 1.15);
      const pos = sampleSerpentine(s);
      this.entities.push({
        id: this.nextEntityId++,
        state: 'queued',
        s,
        x: pos.x,
        z: pos.z,
        facingY: pos.angle,
        arrivalTimeSec: -Math.max(5, (initialCount - i) * 3),
        deskId: null,
        waypoints: [],
        walkPhase: Math.random() * Math.PI * 2,
        isMoving: false,
        seed: Math.floor(Math.random() * 100000),
      });
    }
  }

  setDeskCount(newCount: number) {
    const target = Math.max(2, Math.min(24, Math.round(newCount)));
    const xs = computeDeskPositions(target);
    const updated: DeskItem[] = [];
    for (let i = 0; i < target; i++) {
      const existing = this.desks[i];
      if (existing) {
        existing.x = xs[i];
        updated.push(existing);
      } else {
        updated.push({
          id: i + 1,
          x: xs[i],
          status: 'open',
          assignedEntity: null,
          serviceRemainingSec: 0,
        });
      }
    }
    const dynamicExitX = Math.max(SERPENTINE_GRID.exitX, (xs[xs.length - 1] || 8) + 2.8);
    if (target < this.desks.length) {
      for (let i = target; i < this.desks.length; i++) {
        const removed = this.desks[i];
        if (removed.assignedEntity) {
          const ent = this.entities.find((e) => e.id === removed.assignedEntity);
          if (ent) {
            ent.state = 'exiting';
            ent.deskId = null;
            ent.waypoints = [
              { x: ent.x, z: SERPENTINE_GRID.apronZ },
              { x: dynamicExitX, z: SERPENTINE_GRID.exitZ },
              { x: dynamicExitX, z: SERPENTINE_GRID.exitFarZ },
            ];
          }
        }
      }
    }
    this.desks = updated;
  }

  applyPatch(patch: Record<string, any>) {
    if (!patch) return;
    if (typeof patch.arrivalRatePerHour === 'number') {
      this.arrivalRatePerHour = Math.max(60, Math.min(7000, Math.round(patch.arrivalRatePerHour)));
      this.nextArrivalInSec = Math.min(this.nextArrivalInSec, this.sampleInterArrival());
    }
    if (typeof patch.avgServiceTimeSec === 'number') {
      this.avgServiceTimeSec = Math.max(6, Math.min(120, Math.round(patch.avgServiceTimeSec)));
    }
    if (typeof patch.queueRegime === 'string' && ['M/M/c', 'M/E2/c', 'M/D/c'].includes(patch.queueRegime)) {
      this.queueRegime = patch.queueRegime;
    }
    if (typeof patch.deskCount === 'number') {
      this.setDeskCount(patch.deskCount);
    }
    if (Array.isArray(patch.deskStatuses)) {
      patch.deskStatuses.forEach((st: string, idx: number) => {
        if (this.desks[idx] && (st === 'open' || st === 'closed')) {
          this.desks[idx].status = st;
        }
      });
    }
    if (typeof patch.openAllDesks === 'boolean' && patch.openAllDesks) {
      this.desks.forEach((d) => {
        d.status = 'open';
      });
    }
    if (typeof patch.closeCount === 'number' && patch.closeCount > 0) {
      let closed = 0;
      for (let i = this.desks.length - 1; i >= 0 && closed < patch.closeCount; i--) {
        if (this.desks[i].status === 'open') {
          this.desks[i].status = 'closed';
          closed++;
        }
      }
    }
    if (typeof patch.surgeAdd === 'number' && patch.surgeAdd > 0) {
      this.arrivalRatePerHour = Math.min(7000, this.arrivalRatePerHour + patch.surgeAdd);
      this.nextArrivalInSec = Math.min(this.nextArrivalInSec, this.sampleInterArrival());
    }
  }

  step(dtSimSec: number) {
    if (dtSimSec <= 0) return;
    this.simTimeSec += dtSimSec;

    this.nextArrivalInSec -= dtSimSec;
    const maxEntities = 150;
    let spawnGuard = 0;

    while (this.nextArrivalInSec <= 0 && spawnGuard < 20) {
      spawnGuard++;
      this.nextArrivalInSec += this.sampleInterArrival();
      if (this.entities.length < maxEntities) {
        const approachingCount = this.entities.filter((e) => e.state === 'approaching').length;
        const spawnSlot = getOverflowSlot(approachingCount);
        this.entities.push({
          id: this.nextEntityId++,
          state: 'approaching',
          s: 0,
          x: spawnSlot.x + (Math.random() - 0.5) * 0.6,
          z: Math.max(SERPENTINE_GRID.entryZ, spawnSlot.z + 1.6),
          facingY: Math.PI,
          arrivalTimeSec: this.simTimeSec,
          deskId: null,
          waypoints: [],
          walkPhase: Math.random() * Math.PI * 2,
          isMoving: true,
          seed: Math.floor(Math.random() * 100000),
        });
      }
    }

    const walkSpeed = this.arrivalRatePerHour > 2000 ? 2.4 : 1.75;
    const maxDeskX = this.desks.length > 0 ? this.desks[this.desks.length - 1].x : 8;
    const dynamicExitX = Math.max(SERPENTINE_GRID.exitX, maxDeskX + 2.8);

    for (const desk of this.desks) {
      if (!desk.assignedEntity) continue;
      const ent = this.entities.find((e) => e.id === desk.assignedEntity);
      if (!ent) {
        desk.assignedEntity = null;
        desk.serviceRemainingSec = 0;
        continue;
      }
      if (ent.state === 'at_desk') {
        desk.serviceRemainingSec -= dtSimSec;
        if (desk.serviceRemainingSec <= 0) {
          desk.assignedEntity = null;
          desk.serviceRemainingSec = 0;
          ent.state = 'exiting';
          ent.deskId = null;
          ent.waypoints = [
            { x: desk.x, z: SERPENTINE_GRID.apronZ - 0.35 },
            { x: dynamicExitX, z: SERPENTINE_GRID.exitZ },
            { x: dynamicExitX, z: SERPENTINE_GRID.exitFarZ },
          ];
          this.totalServed += 1;
          this.recentCompletions.push(this.simTimeSec);
        }
      }
    }

    const queuedEntities = this.entities
      .filter((e) => e.state === 'queued')
      .sort((a, b) => b.s - a.s);

    for (let i = 0; i < queuedEntities.length; i++) {
      const ent = queuedEntities[i];
      const maxS =
        i === 0
          ? SERPENTINE_PATH.totalLen
          : Math.max(0, queuedEntities[i - 1].s - SERPENTINE_GRID.spacing);
      if (ent.s < maxS - 0.01) {
        const move = Math.min(maxS - ent.s, walkSpeed * dtSimSec);
        ent.s += move;
        const pos = sampleSerpentine(ent.s);
        ent.x = pos.x;
        ent.z = pos.z;
        ent.facingY = pos.angle;
        ent.walkPhase += move * 4.2;
        ent.isMoving = true;
      } else {
        ent.isMoving = false;
      }
    }

    const freeOpenDesks = this.desks.filter((d) => d.status === 'open' && !d.assignedEntity);
    if (freeOpenDesks.length > 0 && queuedEntities.length > 0) {
      for (const desk of freeOpenDesks) {
        const front = queuedEntities.find(
          (e) => e.state === 'queued' && e.s >= SERPENTINE_PATH.totalLen - 2.6
        );
        if (!front) break;
        desk.assignedEntity = front.id;
        front.state = 'walking_to_desk';
        front.deskId = desk.id;
        front.waypoints = [
          { x: SERPENTINE_GRID.queueEndX, z: SERPENTINE_GRID.apronZ },
          { x: desk.x, z: SERPENTINE_GRID.apronZ },
          { x: desk.x, z: SERPENTINE_GRID.deskFrontZ },
        ];
      }
    }

    let backOfQueueS =
      queuedEntities.length > 0 ? queuedEntities[queuedEntities.length - 1].s : SERPENTINE_PATH.totalLen;

    const approachingEntities = this.entities
      .filter((e) => e.state === 'approaching')
      .sort((a, b) => a.id - b.id);

    for (let i = 0; i < approachingEntities.length; i++) {
      const ent = approachingEntities[i];
      const canEnterQueue = i === 0 && backOfQueueS >= SERPENTINE_GRID.spacing * 0.95;
      const target = canEnterQueue
        ? { x: SERPENTINE_GRID.queueStartX, z: SERPENTINE_GRID.queueStartZ }
        : getOverflowSlot(i);

      const dx = target.x - ent.x;
      const dz = target.z - ent.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.2) {
        ent.x = target.x;
        ent.z = target.z;
        if (canEnterQueue) {
          ent.state = 'queued';
          ent.s = 0;
          ent.waypoints = [];
          const pos = sampleSerpentine(0);
          ent.x = pos.x;
          ent.z = pos.z;
          ent.facingY = pos.angle;
          ent.isMoving = false;
          backOfQueueS = 0;
        } else {
          ent.facingY = Math.PI;
          ent.isMoving = false;
        }
      } else {
        const move = Math.min(dist, walkSpeed * dtSimSec);
        ent.x += (dx / dist) * move;
        ent.z += (dz / dist) * move;
        ent.facingY = Math.atan2(dx, dz);
        ent.walkPhase += move * 4.2;
        ent.isMoving = true;
      }
    }

    for (const ent of this.entities) {
      if (ent.state !== 'walking_to_desk') continue;
      const desk = this.desks.find((d) => d.id === ent.deskId);
      if (!desk) {
        ent.state = 'exiting';
        ent.waypoints = [{ x: SERPENTINE_GRID.exitX, z: SERPENTINE_GRID.exitZ }];
        continue;
      }
      if (ent.waypoints.length > 0) {
        ent.waypoints[ent.waypoints.length - 1].x = desk.x;
      }

      const target = ent.waypoints[0];
      if (!target) {
        ent.state = 'at_desk';
        ent.facingY = Math.PI;
        ent.isMoving = false;
        desk.serviceRemainingSec = this.sampleServiceTime();
        const waitSec = Math.max(0, this.simTimeSec - ent.arrivalTimeSec);
        this.recentWaits.push(waitSec);
        if (this.recentWaits.length > 14) this.recentWaits.shift();
        continue;
      }

      const dx = target.x - ent.x;
      const dz = target.z - ent.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.18) {
        ent.x = target.x;
        ent.z = target.z;
        ent.waypoints.shift();
      } else {
        const move = Math.min(dist, walkSpeed * 1.65 * dtSimSec);
        ent.x += (dx / dist) * move;
        ent.z += (dz / dist) * move;
        ent.facingY = Math.atan2(dx, dz);
        ent.walkPhase += move * 4.2;
        ent.isMoving = true;
      }
    }

    const surviving: SimEntity[] = [];
    for (const ent of this.entities) {
      if (ent.state !== 'exiting') {
        surviving.push(ent);
        continue;
      }
      const target = ent.waypoints[0];
      if (!target) continue;
      const dx = target.x - ent.x;
      const dz = target.z - ent.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.3) {
        ent.waypoints.shift();
        if (ent.waypoints.length > 0) {
          surviving.push(ent);
        }
      } else {
        const move = Math.min(dist, walkSpeed * 1.35 * dtSimSec);
        ent.x += (dx / dist) * move;
        ent.z += (dz / dist) * move;
        ent.facingY = Math.atan2(dx, dz);
        ent.walkPhase += move * 4.2;
        ent.isMoving = true;
        surviving.push(ent);
      }
    }
    this.entities = surviving;

    const cutoff = this.simTimeSec - 60;
    while (this.recentCompletions.length > 0 && this.recentCompletions[0] < cutoff) {
      this.recentCompletions.shift();
    }

    if (this.simTimeSec - this.lastHistoryMark >= 5) {
      this.lastHistoryMark = this.simTimeSec;
      const m = this.getMetrics();
      const mins = Math.floor(this.simTimeSec / 60);
      const secs = Math.floor(this.simTimeSec % 60);
      this.history.push({
        t: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
        wait: m.avgWaitSec,
        queue: m.queueLength,
        throughput: m.throughputPerHour,
      });
      if (this.history.length > 36) this.history.shift();
    }
  }

  getMetrics(): SimMetrics {
    const queued = this.entities.filter((e) => e.state === 'queued' || e.state === 'approaching');
    const openDesks = this.desks.filter((d) => d.status === 'open').length;
    const busyDesks = this.desks.filter((d) => d.status === 'open' && d.assignedEntity).length;
    const utilizationPct = openDesks > 0 ? Math.round((busyDesks / openDesks) * 100) : 0;
    const maxCapacityPerHour = Math.round((openDesks * 3600) / Math.max(1, this.avgServiceTimeSec));

    const estQueueWaitSec =
      openDesks > 0 ? Math.round((queued.length * this.avgServiceTimeSec) / openDesks) : queued.length * 45;
    const recentAvgWait =
      this.recentWaits.length > 0
        ? Math.round(this.recentWaits.reduce((a, b) => a + b, 0) / this.recentWaits.length)
        : estQueueWaitSec;
    const avgWaitSec = Math.round(estQueueWaitSec * 0.6 + recentAvgWait * 0.4);

    const windowSec = Math.max(15, Math.min(60, this.simTimeSec));
    const throughputPerHour = Math.round((this.recentCompletions.length / windowSec) * 3600);
    const queueModel = computeQueueingModel(
      this.arrivalRatePerHour,
      this.avgServiceTimeSec,
      openDesks,
      this.queueRegime
    );

    return {
      simTimeSec: Math.floor(this.simTimeSec),
      queueLength: queued.length,
      avgWaitSec,
      throughputPerHour,
      openDesks,
      totalDesks: this.desks.length,
      busyDesks,
      utilizationPct,
      maxCapacityPerHour,
      arrivalRatePerHour: this.arrivalRatePerHour,
      avgServiceTimeSec: this.avgServiceTimeSec,
      totalServed: this.totalServed,
      slaThresholdSec: this.slaThresholdSec,
      deskStatuses: this.desks.map((d) => d.status),
      queueRegime: this.queueRegime,
      queueModel,
    };
  }
}

function createProceduralTileTexture(baseHex: string, lineHex: string, repeatX = 18, repeatY = 18) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.025)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 4, 4);
  }

  ctx.strokeStyle = lineHex;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 254, 254);
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBoardTexture(title: string, rows: string[][], accentHex: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 1024, 384);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 1024, 72);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(title, 32, 48);

  rows.forEach((row, idx) => {
    const y = 132 + idx * 62;
    ctx.fillStyle = idx % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.01)';
    ctx.fillRect(20, y - 38, 984, 52);

    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 28px monospace';
    ctx.fillText(row[0], 36, y);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 26px sans-serif';
    ctx.fillText(row[1], 230, y);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 24px monospace';
    ctx.fillText(row[2], 580, y);

    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 24px monospace';
    ctx.fillText(row[3], 810, y);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlaqueTexture(label: string, index: number, isOpen: boolean, accentHex: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isOpen ? accentHex : '#334155';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = isOpen ? '#93c5fd' : '#64748b';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 120);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 36px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${label.toUpperCase()} ${String(index).padStart(2, '0')}`, 128, 62);

  ctx.fillStyle = isOpen ? '#a7f3d0' : '#fca5a5';
  ctx.font = 'bold 24px monospace';
  ctx.fillText(isOpen ? '● OPEN' : '● CLOSED', 128, 102);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildHumanMesh(domainId: string, seed: number) {
  const group = new THREE.Group();
  const skinTones = [0xf5d0b5, 0xe8b490, 0xc68642, 0x8d5524, 0xf1c27d];
  const shirtColors =
    domainId === 'warehouse'
      ? [0xfacc15, 0xf97316, 0xeab308, 0x84cc16]
      : domainId === 'hospital'
      ? [0x38bdf8, 0x64748b, 0xf472b6, 0x34d399, 0x818cf8]
      : [0x2563eb, 0x0f766e, 0x9333ea, 0xe11d48, 0x334155, 0xd97706, 0x059669];
  const pantsColors = [0x1e293b, 0x334155, 0x1e3a8a, 0x44403c, 0x0f172a];
  const hairColors = [0x1c1917, 0x451a03, 0x78350f, 0xd97706, 0x71717a];

  const skinMat = new THREE.MeshStandardMaterial({
    color: skinTones[seed % skinTones.length],
    roughness: 0.65,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: shirtColors[(seed >> 2) % shirtColors.length],
    roughness: 0.72,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: pantsColors[(seed >> 3) % pantsColors.length],
    roughness: 0.8,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColors[(seed >> 4) % hairColors.length],
    roughness: 0.85,
  });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });

  const makeLeg = (side: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.11, 0.78, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.06, 0.38, 10), pantsMat);
    thigh.position.y = -0.19;
    thigh.castShadow = true;
    legPivot.add(thigh);

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.048, 0.34, 10), pantsMat);
    calf.position.y = -0.54;
    calf.castShadow = true;
    legPivot.add(calf);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.22), shoeMat);
    shoe.position.set(0, -0.73, 0.04);
    legPivot.add(shoe);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.025, 0.23), soleMat);
    sole.position.set(0, -0.77, 0.04);
    legPivot.add(sole);

    return legPivot;
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  group.add(leftLeg, rightLeg);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.2), pantsMat);
  pelvis.position.y = 0.84;
  group.add(pelvis);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.22), shirtMat);
  torso.position.y = 1.14;
  torso.castShadow = true;
  group.add(torso);

  if (domainId === 'warehouse') {
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.15,
      roughness: 0.35,
    });
    const stripe1 = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.045, 0.23), stripeMat);
    stripe1.position.y = 1.05;
    const stripe2 = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.045, 0.23), stripeMat);
    stripe2.position.y = 1.22;
    group.add(stripe1, stripe2);
  }

  const makeArm = (side: number) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.24, 1.32, 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.28, 8), shirtMat);
    upper.position.y = -0.14;
    upper.castShadow = true;
    armPivot.add(upper);

    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.036, 0.24, 8), skinMat);
    lower.position.y = -0.38;
    armPivot.add(lower);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat);
    hand.position.y = -0.52;
    armPivot.add(hand);
    return armPivot;
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  group.add(leftArm, rightArm);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.1, 8), skinMat);
  neck.position.y = 1.42;
  group.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 14), skinMat);
  head.position.y = 1.56;
  head.castShadow = true;
  group.add(head);

  if (domainId === 'warehouse') {
    const hatMat = new THREE.MeshStandardMaterial({
      color: seed % 2 === 0 ? 0xfacc15 : 0xf8fafc,
      roughness: 0.3,
    });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.148, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      hatMat
    );
    dome.position.y = 1.58;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 14), hatMat);
    brim.position.set(0, 1.59, 0.03);
    group.add(dome, brim);
  } else {
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.142, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    hair.position.y = 1.58;
    group.add(hair);
  }

  if (domainId === 'airport') {
    const lugColors = [0x1e3a8a, 0xbe123c, 0x0f766e, 0x475569, 0x7c3aed];
    const lugMat = new THREE.MeshStandardMaterial({
      color: lugColors[seed % lugColors.length],
      roughness: 0.35,
      metalness: 0.25,
    });
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.46, 0.18), lugMat);
    bag.position.set(0.36, 0.28, -0.05);
    bag.castShadow = true;
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.38, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 })
    );
    handle.position.set(0.36, 0.65, -0.05);
    group.add(bag, handle);
  } else if (domainId === 'warehouse') {
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xb48454, roughness: 0.85 });
    const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.28), boxMat);
    parcel.position.set(0, 1.02, 0.28);
    parcel.castShadow = true;
    const tape = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.04, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.5 })
    );
    tape.position.set(0, 1.14, 0.28);
    group.add(parcel, tape);
    leftArm.rotation.x = -0.9;
    rightArm.rotation.x = -0.9;
  } else if (domainId === 'railway') {
    const packMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 0.14), packMat);
    pack.position.set(0, 1.15, -0.18);
    pack.castShadow = true;
    group.add(pack);
    if (seed % 2 === 0) {
      const briefcase = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.26, 0.34),
        new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.5 })
      );
      briefcase.position.set(0.3, 0.62, 0.04);
      group.add(briefcase);
    }
  } else if (domainId === 'hospital') {
    const clipMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.02), clipMat);
    board.position.set(0.24, 0.96, 0.16);
    board.rotation.x = -0.4;
    group.add(board);
  }

  const ringGeo = new THREE.RingGeometry(0.34, 0.42, 24);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.8,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  group.add(ring);

  group.userData = { leftLeg, rightLeg, leftArm, rightArm, ringMat, domainId };
  return group;
}

function buildStationUnit(domainId: string, index: number, deskLabel: string, isOpen: boolean, accentHex: string) {
  const group = new THREE.Group();
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    roughness: 0.35,
    metalness: 0.2,
  });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.3 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.78 });

  if (domainId === 'railway') {
    const bodyL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.02, 1.45), steelMat);
    bodyL.position.set(-0.55, 0.51, 0);
    bodyL.castShadow = true;
    const bodyR = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.02, 1.45), steelMat);
    bodyR.position.set(0.55, 0.51, 0);
    bodyR.castShadow = true;
    const paddleMat = new THREE.MeshPhysicalMaterial({
      color: isOpen ? 0x38bdf8 : 0xef4444,
      transparent: true,
      opacity: 0.48,
      roughness: 0.15,
    });
    const paddleL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.76, 0.04), paddleMat);
    paddleL.position.set(isOpen ? -0.35 : -0.2, 0.56, 0.1);
    const paddleR = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.76, 0.04), paddleMat);
    paddleR.position.set(isOpen ? 0.35 : 0.2, 0.56, 0.1);

    const reader = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.05, 0.22),
      new THREE.MeshStandardMaterial({
        color: isOpen ? 0x10b981 : 0xef4444,
        emissive: isOpen ? 0x10b981 : 0xef4444,
        emissiveIntensity: 0.6,
      })
    );
    reader.position.set(0.55, 1.04, 0.5);
    group.add(bodyL, bodyR, paddleL, paddleR, reader);
  } else if (domainId === 'warehouse') {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.92, 1.05), darkMat);
    bench.position.set(0, 0.46, 0);
    bench.castShadow = true;
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 1.1), steelMat);
    top.position.set(0, 0.95, 0);
    const gantryL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.15, 0.1), accentMat);
    gantryL.position.set(-0.78, 1.5, -0.1);
    const gantryR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.15, 0.1), accentMat);
    gantryR.position.set(0.78, 1.5, -0.1);
    const gantryTop = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.12, 0.14), accentMat);
    gantryTop.position.set(0, 2.08, -0.1);
    const conveyor = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.3, 1.45), darkMat);
    conveyor.position.set(0.75, 0.15, -0.2);
    group.add(bench, top, gantryL, gantryR, gantryTop, conveyor);
  } else if (domainId === 'hospital') {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.02, 0.92), lightMat);
    pod.position.set(0, 0.51, 0);
    pod.castShadow = true;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.67, 0.16, 0.94), accentMat);
    trim.position.set(0, 0.94, 0);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 0.65, 0.04),
      new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.35, roughness: 0.1 })
    );
    glass.position.set(0, 1.38, 0.36);
    const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.05), darkMat);
    monitor.position.set(-0.35, 1.24, -0.05);
    group.add(pod, trim, glass, monitor);
  } else {
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.02, 0.95), lightMat);
    desk.position.set(0, 0.51, 0);
    desk.castShadow = true;
    const frontAccent = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.22, 0.97), accentMat);
    frontAccent.position.set(0, 0.14, 0);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 1.25), darkMat);
    belt.position.set(0.95, 0.12, 0.1);
    const mon1 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.04), darkMat);
    mon1.position.set(-0.3, 1.22, 0.08);
    mon1.rotation.x = -0.25;
    const mon2 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.04), darkMat);
    mon2.position.set(0.28, 1.22, 0.08);
    mon2.rotation.x = -0.25;
    group.add(desk, frontAccent, belt, mon1, mon2);
  }

  if (isOpen && domainId !== 'railway') {
    const staff = new THREE.Group();
    const sTorso = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.44, 0.2),
      new THREE.MeshStandardMaterial({
        color: domainId === 'hospital' ? 0x0ea5e9 : domainId === 'warehouse' ? 0xf59e0b : 0x1e3a8a,
        roughness: 0.6,
      })
    );
    sTorso.position.set(0, 1.12, -0.78);
    const sHead = new THREE.Mesh(
      new THREE.SphereGeometry(0.125, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xe8b490, roughness: 0.65 })
    );
    sHead.position.set(0, 1.48, -0.78);
    staff.add(sTorso, sHead);
    group.add(staff);
  }

  const plaqueTex = createPlaqueTexture(deskLabel, index, isOpen, accentHex);
  const plaque = new THREE.Mesh(
    new THREE.BoxGeometry(1.38, 0.62, 0.08),
    new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.35 })
  );
  plaque.position.set(0, 2.75, 0.1);
  const rodL = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 6), steelMat);
  rodL.position.set(-0.5, 3.6, 0.1);
  const rodR = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 6), steelMat);
  rodR.position.set(0.5, 3.6, 0.1);
  group.add(plaque, rodL, rodR);

  return group;
}

function buildSerpentineBarriers(domain: DomainBlueprint) {
  const group = new THREE.Group();
  const isWarehouse = domain.id === 'warehouse';
  const postMat = new THREE.MeshStandardMaterial({
    color: isWarehouse ? 0xf59e0b : domain.id === 'hospital' ? 0xf8fafc : 0x1e293b,
    roughness: 0.35,
    metalness: 0.65,
  });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.6 });
  const primaryBeltMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(domain.beltPrimary),
    roughness: 0.6,
  });
  const priorityBeltMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(domain.beltPriority),
    roughness: 0.6,
  });

  const segments = [
    { x0: -4.0, z0: 5.2, x1: 6.4, z1: 5.2, priority: false },
    { x0: 6.4, z0: 5.2, x1: 6.4, z1: -2.8, priority: true },
    { x0: -6.4, z0: 5.2, x1: -6.4, z1: -2.8, priority: true },
    { x0: -6.4, z0: 3.2, x1: 4.0, z1: 3.2, priority: false },
    { x0: -4.0, z0: 1.2, x1: 6.4, z1: 1.2, priority: false },
    { x0: -6.4, z0: -0.8, x1: 4.0, z1: -0.8, priority: false },
    { x0: -4.0, z0: -2.8, x1: 6.4, z1: -2.8, priority: true },
  ];

  const postPositions = new Set<string>();
  const addPost = (x: number, z: number) => {
    const key = `${x.toFixed(1)},${z.toFixed(1)}`;
    if (postPositions.has(key)) return;
    postPositions.add(key);

    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(isWarehouse ? 0.055 : 0.032, isWarehouse ? 0.055 : 0.032, 0.94, 10),
      postMat
    );
    post.position.set(x, 0.47, z);
    post.castShadow = true;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.04, 14), baseMat);
    base.position.set(x, 0.02, z);
    group.add(post, base);
  };

  segments.forEach((seg) => {
    const dx = seg.x1 - seg.x0;
    const dz = seg.z1 - seg.z0;
    const len = Math.hypot(dx, dz);
    const steps = Math.max(2, Math.round(len / 2.2));
    for (let i = 0; i <= steps; i++) {
      addPost(seg.x0 + (dx * i) / steps, seg.z0 + (dz * i) / steps);
    }

    const belt = new THREE.Mesh(
      new THREE.BoxGeometry(len, isWarehouse ? 0.1 : 0.055, isWarehouse ? 0.06 : 0.018),
      seg.priority ? priorityBeltMat : primaryBeltMat
    );
    belt.position.set((seg.x0 + seg.x1) / 2, 0.84, (seg.z0 + seg.z1) / 2);
    belt.rotation.y = -Math.atan2(dz, dx);
    group.add(belt);

    if (isWarehouse) {
      const lowerRail = belt.clone();
      lowerRail.position.y = 0.45;
      group.add(lowerRail);
    }
  });

  return group;
}

function buildEnvironmentShell(domain: DomainBlueprint) {
  const group = new THREE.Group();
  const floorTex = createProceduralTileTexture(domain.floorColor, '#cbd5e1', 32, 22);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(66, 36),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.32, metalness: 0.08 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(domain.wallColor), roughness: 0.8 });
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(66, 9, 0.5), wallMat);
  backWall.position.set(0, 4.5, -10.8);
  backWall.receiveShadow = true;
  group.add(backWall);

  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.55, metalness: 0.2 });
  [-24, -14, -4.5, 4.5, 14, 24].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, 9, 0.65), pillarMat);
    pillar.position.set(px, 4.5, -9.8);
    pillar.castShadow = true;
    group.add(pillar);
  });

  const beamMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 });
  [-20, -10, 0, 10, 20].forEach((bx) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.32, 28), beamMat);
    beam.position.set(bx, 7.6, -1);
    group.add(beam);
  });

  const boardTex = createBoardTexture(domain.boardTitle, domain.boardRows, domain.accent);
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(8.8, 3.2, 0.22),
    new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.25 })
  );
  board.position.set(-4.2, 5.2, -10.45);
  group.add(board);

  if (domain.id === 'warehouse') {
    const rackMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xb48454, roughness: 0.85 });
    [-25, 25].forEach((rx) => {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(1.4, 4.2, 7.5), rackMat);
      rack.position.set(rx, 2.1, -2);
      group.add(rack);
      for (let i = 0; i < 4; i++) {
        const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 1.3), boxMat);
        pallet.position.set(rx, 0.9 + (i % 2) * 1.4, -4.5 + i * 1.7);
        group.add(pallet);
      }
    });
  } else if (domain.id === 'hospital') {
    const crossMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 0.1), crossMat);
    c1.position.set(4.5, 5.2, -10.45);
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.95, 0.1), crossMat);
    c2.position.set(4.5, 5.2, -10.45);
    group.add(c1, c2);
  } else if (domain.id === 'railway') {
    const trainMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.3, metalness: 0.45 });
    const train = new THREE.Mesh(new THREE.BoxGeometry(18, 2.8, 2.2), trainMat);
    train.position.set(5, 1.4, -12.6);
    group.add(train);
  }

  return group;
}

function extractJsonObject(text: string): any {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

async function callOpenRouter({
  apiKey,
  model,
  systemPrompt,
  userPrompt,
}: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
}) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('NO_KEY');
  }

  const sendReq = async (targetModel: string) => {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : 'https://parallax.local',
        'X-Title': 'Parallax Simulation Platform',
      },
      body: JSON.stringify({
        model: targetModel,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) {
      const err: any = new Error(`HTTP_${res.status}`);
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content || '';
    const parsed = extractJsonObject(content);
    if (!parsed) throw new Error('BAD_JSON');
    return { parsed, usedModel: data?.model || targetModel };
  };

  try {
    return await sendReq(model || 'openrouter/free');
  } catch (err: any) {
    if (err.status === 429 && model !== 'openrouter/free') {
      return await sendReq('openrouter/free');
    }
    throw err;
  }
}

function parseWorldPromptLocally(promptText: string): DomainBlueprint {
  const lower = promptText.toLowerCase();
  let domainKey = 'airport';
  if (lower.includes('train') || lower.includes('rail') || lower.includes('metro') || lower.includes('station')) {
    domainKey = 'railway';
  } else if (lower.includes('hospital') || lower.includes('triage') || lower.includes('clinic') || lower.includes('patient')) {
    domainKey = 'hospital';
  } else if (lower.includes('warehouse') || lower.includes('fulfillment') || lower.includes('parcel') || lower.includes('logistics')) {
    domainKey = 'warehouse';
  }

  const base = { ...DOMAIN_BLUEPRINTS[domainKey] };
  const rateMatch = lower.match(/(\d{2,5})\s*(?:per\s*hour|\/hr|\/h|passengers|commuters|patients|operators)/);
  if (rateMatch) base.arrivalRatePerHour = Math.max(60, Math.min(7000, parseInt(rateMatch[1], 10)));

  const deskMatch = lower.match(/(\d{1,2})\s*(?:counter|desk|lane|gate|pod|station)/);
  if (deskMatch) base.deskCount = Math.max(2, Math.min(24, parseInt(deskMatch[1], 10)));

  const secMatch = lower.match(/(\d{1,3})\s*(?:sec|second)/);
  if (secMatch) base.avgServiceTimeSec = Math.max(6, Math.min(120, parseInt(secMatch[1], 10)));

  return base;
}

function parseCommandLocally(commandText: string, metrics: SimMetrics) {
  const lower = commandText.toLowerCase();
  const patch: Record<string, any> = {};
  const notes: string[] = [];

  if (lower.includes('double')) {
    patch.arrivalRatePerHour = Math.min(7000, metrics.arrivalRatePerHour * 2);
    notes.push(`Doubled arrivals to ${patch.arrivalRatePerHour}/hr`);
  } else if (lower.includes('half') || lower.includes('cut traffic')) {
    patch.arrivalRatePerHour = Math.max(60, Math.round(metrics.arrivalRatePerHour / 2));
    notes.push(`Reduced arrivals to ${patch.arrivalRatePerHour}/hr`);
  } else if (lower.includes('surge') || lower.includes('spike')) {
    const num = lower.match(/\+?\s*(\d{2,4})/);
    const add = num ? parseInt(num[1], 10) : 500;
    patch.arrivalRatePerHour = Math.min(7000, metrics.arrivalRatePerHour + add);
    notes.push(`Triggered surge to ${patch.arrivalRatePerHour}/hr`);
  } else {
    const setRate = lower.match(/(\d{3,4})\s*(?:\/hr|per hour|\/h)/);
    if (setRate) {
      patch.arrivalRatePerHour = Math.max(60, Math.min(7000, parseInt(setRate[1], 10)));
      notes.push(`Set arrival rate to ${patch.arrivalRatePerHour}/hr`);
    }
  }

  const addDesks = lower.match(/add\s*(\d+)/);
  if (addDesks) {
    const nextCount = Math.min(24, metrics.totalDesks + parseInt(addDesks[1], 10));
    patch.deskCount = nextCount;
    patch.openAllDesks = true;
    notes.push(`Expanded capacity to ${nextCount} stations`);
  }

  const removeDesks = lower.match(/remove\s*(\d+)/);
  if (removeDesks) {
    const nextCount = Math.max(2, metrics.totalDesks - parseInt(removeDesks[1], 10));
    patch.deskCount = nextCount;
    notes.push(`Reduced capacity to ${nextCount} stations`);
  }

  if (lower.includes('open all')) {
    patch.openAllDesks = true;
    notes.push('Opened all stations');
  } else if (lower.includes('close')) {
    const specific = lower.match(/close\s*(?:counter|desk|lane|gate|pod|station)?\s*(\d+)/);
    if (specific) {
      const idx = parseInt(specific[1], 10) - 1;
      const nextStatuses = [...metrics.deskStatuses];
      if (idx >= 0 && idx < nextStatuses.length) {
        nextStatuses[idx] = 'closed';
        patch.deskStatuses = nextStatuses;
        notes.push(`Closed station #${idx + 1}`);
      }
    } else {
      patch.closeCount = 2;
      notes.push('Closed 2 active stations');
    }
  }

  if (lower.includes('faster') || lower.includes('speed up')) {
    patch.avgServiceTimeSec = Math.max(10, metrics.avgServiceTimeSec - 10);
    notes.push(`Accelerated service to ${patch.avgServiceTimeSec}s`);
  } else if (lower.includes('slower') || lower.includes('jam')) {
    patch.avgServiceTimeSec = Math.min(120, metrics.avgServiceTimeSec + 12);
    notes.push(`Slowed service to ${patch.avgServiceTimeSec}s`);
  }

  if (notes.length === 0) {
    patch.arrivalRatePerHour = Math.min(7000, metrics.arrivalRatePerHour + 250);
    notes.push(`Increased inflow to ${patch.arrivalRatePerHour}/hr`);
  }

  return { summary: notes.join(' · '), patch };
}

function runLocalBottleneckAnalysis(metrics: SimMetrics, worldConfig: DomainBlueprint): AnalysisReport {
  const qm =
    metrics.queueModel ||
    computeQueueingModel(metrics.arrivalRatePerHour, metrics.avgServiceTimeSec, metrics.openDesks, metrics.queueRegime);
  const demandRatio =
    metrics.maxCapacityPerHour > 0 ? metrics.arrivalRatePerHour / metrics.maxCapacityPerHour : 2.5;
  const rawDesksNeeded = Math.ceil((metrics.arrivalRatePerHour * metrics.avgServiceTimeSec) / 3600);
  const redundancyBuffer = metrics.arrivalRatePerHour >= 1000 ? 3 : 2;
  const requiredDesks = Math.min(24, Math.max(2, rawDesksNeeded + redundancyBuffer));

  let severity: 'healthy' | 'warning' | 'critical' = 'healthy';
  let headline = `Flow stable under ${qm.regime} (ρ = ${qm.rho})`;
  let recommendation = `${qm.regime} Erlang-C model shows traffic intensity ρ = ${qm.rho} with ${qm.probWaitPct}% wait probability and analytical Wq = ${qm.analyticalWaitSec ?? '∞'}s. Current ${metrics.openDesks} active ${worldConfig.deskLabel.toLowerCase()}s maintain our +${redundancyBuffer} redundancy margin.`;
  const fixPatch: Record<string, any> = {};

  if (
    metrics.openDesks < metrics.totalDesks &&
    (demandRatio > 0.82 || metrics.queueLength > 10 || metrics.openDesks < requiredDesks)
  ) {
    severity = 'warning';
    headline = `Idle ${worldConfig.deskLabel.toLowerCase()} capacity pushing ρ = ${qm.rho}`;
    recommendation = `${metrics.totalDesks - metrics.openDesks} physical ${worldConfig.deskLabel.toLowerCase()}(s) are closed while ${qm.regime} traffic intensity is ρ = ${qm.rho} (${qm.probWaitPct}% wait probability). Reopening stations${requiredDesks > metrics.totalDesks ? ` and expanding to ${requiredDesks}` : ''} restores stability and a +${redundancyBuffer} redundancy buffer.`;
    fixPatch.openAllDesks = true;
    if (requiredDesks > metrics.totalDesks) {
      fixPatch.deskCount = requiredDesks;
      fixPatch.deskStatuses = Array(requiredDesks).fill('open');
    }
  } else if (requiredDesks > metrics.totalDesks) {
    severity = !qm.stable || demandRatio > 1 ? 'critical' : 'warning';
    const addCount = requiredDesks - metrics.totalDesks;
    const isDeficit = !qm.stable || metrics.maxCapacityPerHour < metrics.arrivalRatePerHour;
    headline = isDeficit
      ? `Unstable ${qm.regime} queue (ρ = ${qm.rho}) — add ${addCount} ${worldConfig.deskLabel.toLowerCase()}(s)`
      : `Low redundancy margin (ρ = ${qm.rho}) — add ${addCount} ${worldConfig.deskLabel.toLowerCase()}(s)`;
    recommendation = isDeficit
      ? `Under ${qm.regime}, traffic intensity ρ = ${qm.rho} ≥ 1.0 causes unbounded queue growth (${metrics.arrivalRatePerHour}/hr vs ${metrics.maxCapacityPerHour}/hr capacity). Expanding from ${metrics.totalDesks} to ${requiredDesks} ${worldConfig.deskLabel.toLowerCase()}s stabilizes ρ < 1 and adds +${redundancyBuffer} redundant stations.`
      : `Erlang-C intensity ρ = ${qm.rho} (${qm.probWaitPct}% wait probability) leaves less than our +${redundancyBuffer} redundancy buffer. Expanding from ${metrics.totalDesks} to ${requiredDesks} ${worldConfig.deskLabel.toLowerCase()}s absorbs surges and keeps Wq well below SLA.`;
    fixPatch.deskCount = requiredDesks;
    fixPatch.deskStatuses = Array(requiredDesks).fill('open');
  } else if (metrics.avgWaitSec > metrics.slaThresholdSec) {
    severity = 'warning';
    headline = `Service cycle time exceeding ${metrics.slaThresholdSec}s SLA`;
    const faster = Math.max(10, Math.round(metrics.avgServiceTimeSec * 0.78));
    recommendation = `Trimming average processing time from ${metrics.avgServiceTimeSec}s to ${faster}s lowers ρ from ${qm.rho} and brings both Erlang-C Wq and live waits under SLA while keeping +${redundancyBuffer} redundant stations.`;
    fixPatch.avgServiceTimeSec = faster;
    fixPatch.openAllDesks = true;
  } else {
    fixPatch.openAllDesks = true;
  }

  return {
    severity,
    headline,
    recommendation,
    demandRatio: Number(demandRatio.toFixed(2)),
    suggestedDesks: requiredDesks,
    fixPatch,
  };
}

export default function App() {
  const [worldConfig, setWorldConfig] = useState<DomainBlueprint>(DOMAIN_BLUEPRINTS.airport);
  const [showStudio, setShowStudio] = useState(true);
  const [studioPrompt, setStudioPrompt] = useState(DOMAIN_BLUEPRINTS.airport.defaultPrompt);
  const [selectedBlueprint, setSelectedBlueprint] = useState('airport');
  const [isGenerating, setIsGenerating] = useState(false);

  const [isPlaying, setIsPlaying] = useState(true);
  const [simSpeed, setSimSpeed] = useState(2);
  const [activeTab, setActiveTab] = useState<'telemetry' | 'controls' | 'analyst'>('telemetry');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [activeCam, setActiveCam] = useState<keyof typeof CAMERA_PRESETS>('isometric');

  const [commandInput, setCommandInput] = useState('');
  const [isCommandBusy, setIsCommandBusy] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<AnalysisReport | null>(null);
  const [impactSnapshot, setImpactSnapshot] = useState<{
    appliedAtSimSec: number;
    beforeWait: number;
    beforeQueue: number;
    beforeThroughput: number;
  } | null>(null);
  const [eventLog, setEventLog] = useState<{ id: number; text: string; source: string; time: string }[]>([]);
  const [lastAiTrace, setLastAiTrace] = useState<AiTrace | null>(null);
  const [showJsonTrace, setShowJsonTrace] = useState(false);
  const [copiedTrace, setCopiedTrace] = useState(false);

  const [showAiModal, setShowAiModal] = useState(false);
  const [apiKey, setApiKey] = useState(() => {
    try {
      return localStorage.getItem('parallax_openrouter_key') || '';
    } catch {
      return '';
    }
  });
  const [aiModel, setAiModel] = useState(() => {
    try {
      return localStorage.getItem('parallax_openrouter_model') || 'openrouter/free';
    } catch {
      return 'openrouter/free';
    }
  });
  const [draftKey, setDraftKey] = useState(apiKey);
  const [draftModel, setDraftModel] = useState(aiModel);

  const engineRef = useRef<WorldSimEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new WorldSimEngine(DOMAIN_BLUEPRINTS.airport);
  }

  const [metrics, setMetrics] = useState<SimMetrics>(() => engineRef.current!.getMetrics());
  const [history, setHistory] = useState<HistoryPoint[]>([]);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneStateRef = useRef({
    scene: null as THREE.Scene | null,
    camera: null as THREE.PerspectiveCamera | null,
    renderer: null as THREE.WebGLRenderer | null,
    envGroup: null as THREE.Group | null,
    deskGroup: null as THREE.Group | null,
    barrierGroup: null as THREE.Group | null,
    humanMeshes: new Map<number, THREE.Group>(),
    lastDomainId: null as string | null,
    lastDeskSig: '',
    orbit: {
      theta: CAMERA_PRESETS.isometric.theta,
      phi: CAMERA_PRESETS.isometric.phi,
      radius: CAMERA_PRESETS.isometric.radius,
      target: new THREE.Vector3(...CAMERA_PRESETS.isometric.target),
      desiredTheta: CAMERA_PRESETS.isometric.theta,
      desiredPhi: CAMERA_PRESETS.isometric.phi,
      desiredRadius: CAMERA_PRESETS.isometric.radius,
      desiredTarget: new THREE.Vector3(...CAMERA_PRESETS.isometric.target),
      isDragging: false,
      isPanning: false,
      lastX: 0,
      lastY: 0,
    },
  });

  const isPlayingRef = useRef(isPlaying);
  const simSpeedRef = useRef(simSpeed);
  const worldConfigRef = useRef(worldConfig);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    simSpeedRef.current = simSpeed;
  }, [simSpeed]);

  useEffect(() => {
    worldConfigRef.current = worldConfig;
  }, [worldConfig]);

  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600;700&family=Playfair+Display:wght@600;700&display=swap';
    document.head.appendChild(link);

    const resetStyle = document.createElement('style');
    resetStyle.textContent = `
      html, body, #root {
        width: 100% !important;
        height: 100% !important;
        max-width: none !important;
        margin: 0 !important;
        padding: 0 !important;
        overflow: hidden !important;
      }
    `;
    document.head.appendChild(resetStyle);

    const probe = document.createElement('div');
    probe.className = 'hidden';
    document.body.appendChild(probe);
    const hasTailwind = window.getComputedStyle(probe).display === 'none';
    document.body.removeChild(probe);

    if (!hasTailwind && !document.querySelector('script[data-parallax-tw]')) {
      const twScript = document.createElement('script');
      twScript.src = 'https://cdn.tailwindcss.com';
      twScript.setAttribute('data-parallax-tw', 'true');
      document.head.appendChild(twScript);
    }

    return () => {
      if (link.parentNode) link.parentNode.removeChild(link);
      if (resetStyle.parentNode) resetStyle.parentNode.removeChild(resetStyle);
    };
  }, []);

  const pushLog = useCallback((text: string, source = 'Engine') => {
    setEventLog((prev) => [
      {
        id: Date.now() + Math.random(),
        text,
        source,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      },
      ...prev.slice(0, 14),
    ]);
  }, []);

  const selectCameraPreset = useCallback((key: keyof typeof CAMERA_PRESETS) => {
    const preset = CAMERA_PRESETS[key];
    if (!preset) return;
    setActiveCam(key);
    const o = sceneStateRef.current.orbit;
    o.desiredTheta = preset.theta;
    o.desiredPhi = preset.phi;
    o.desiredRadius = preset.radius;
    o.desiredTarget.set(...preset.target);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeef2f6);
    scene.fog = new THREE.Fog(0xeef2f6, 36, 95);

    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;

    const camera = new THREE.PerspectiveCamera(
      44,
      initW / Math.max(1, initH),
      0.1,
      160
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initW, initH);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0xf1f5f9);
      const panelMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const pTop = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), panelMat);
      pTop.position.set(0, 10, 0);
      pTop.rotation.x = Math.PI / 2;
      envScene.add(pTop);
      scene.environment = pmrem.fromScene(envScene, 0.04).texture;
      pmrem.dispose();
    } catch {}

    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.05);
    scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xfffbeb, 1.25);
    dir.position.set(12, 22, 14);
    dir.castShadow = true;
    dir.shadow.mapSize.width = 2048;
    dir.shadow.mapSize.height = 2048;
    dir.shadow.camera.left = -18;
    dir.shadow.camera.right = 18;
    dir.shadow.camera.top = 18;
    dir.shadow.camera.bottom = -18;
    dir.shadow.bias = -0.0005;
    scene.add(dir);

    const fill = new THREE.DirectionalLight(0xbae6fd, 0.45);
    fill.position.set(-14, 10, -8);
    scene.add(fill);

    const envGroup = new THREE.Group();
    const deskGroup = new THREE.Group();
    const barrierGroup = new THREE.Group();
    const humanGroup = new THREE.Group();
    scene.add(envGroup, deskGroup, barrierGroup, humanGroup);

    const st = sceneStateRef.current;
    st.scene = scene;
    st.camera = camera;
    st.renderer = renderer;
    st.envGroup = envGroup;
    st.deskGroup = deskGroup;
    st.barrierGroup = barrierGroup;
    st.humanMeshes = new Map();
    st.lastDomainId = null;
    st.lastDeskSig = '';

    const domEl = renderer.domElement;
    const onPointerDown = (e: PointerEvent) => {
      st.orbit.lastX = e.clientX;
      st.orbit.lastY = e.clientY;
      if (e.button === 2 || e.shiftKey) {
        st.orbit.isPanning = true;
      } else {
        st.orbit.isDragging = true;
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      const dx = e.clientX - st.orbit.lastX;
      const dy = e.clientY - st.orbit.lastY;
      st.orbit.lastX = e.clientX;
      st.orbit.lastY = e.clientY;
      if (st.orbit.isDragging) {
        st.orbit.desiredTheta -= dx * 0.0065;
        st.orbit.desiredPhi = Math.max(0.08, Math.min(1.42, st.orbit.desiredPhi - dy * 0.0065));
      } else if (st.orbit.isPanning) {
        const panScale = st.orbit.desiredRadius * 0.0014;
        st.orbit.desiredTarget.x -= dx * panScale;
        st.orbit.desiredTarget.z -= dy * panScale;
      }
    };
    const onPointerUp = () => {
      st.orbit.isDragging = false;
      st.orbit.isPanning = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      st.orbit.desiredRadius = Math.max(8, Math.min(56, st.orbit.desiredRadius + e.deltaY * 0.018));
    };
    const onContext = (e: MouseEvent) => e.preventDefault();

    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('wheel', onWheel, { passive: false });
    domEl.addEventListener('contextmenu', onContext);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    const resizeObserver = new ResizeObserver(() => onResize());
    resizeObserver.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let uiSyncAccum = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dtReal = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const engine = engineRef.current!;
      const cfg = worldConfigRef.current;

      if (isPlayingRef.current) {
        engine.step(dtReal * simSpeedRef.current);
      }

      if (st.lastDomainId !== cfg.id) {
        st.lastDomainId = cfg.id;
        envGroup.clear();
        barrierGroup.clear();
        envGroup.add(buildEnvironmentShell(cfg));
        barrierGroup.add(buildSerpentineBarriers(cfg));
        st.humanMeshes.forEach((mesh) => humanGroup.remove(mesh));
        st.humanMeshes.clear();
        st.lastDeskSig = '';
      }

      const deskSig = `${cfg.id}:${engine.desks.map((d) => `${d.id}-${d.status}-${d.x.toFixed(2)}`).join('|')}`;
      if (st.lastDeskSig !== deskSig) {
        st.lastDeskSig = deskSig;
        deskGroup.clear();
        engine.desks.forEach((d) => {
          const unit = buildStationUnit(cfg.id, d.id, cfg.deskLabel, d.status === 'open', cfg.accent);
          unit.position.set(d.x, 0, SERPENTINE_GRID.deskZ);
          deskGroup.add(unit);
        });
      }

      const activeIds = new Set<number>();
      for (const ent of engine.entities) {
        activeIds.add(ent.id);
        let mesh = st.humanMeshes.get(ent.id);
        if (!mesh) {
          mesh = buildHumanMesh(cfg.id, ent.seed);
          humanGroup.add(mesh);
          st.humanMeshes.set(ent.id, mesh);
        }
        mesh.position.set(ent.x, 0, ent.z);
        mesh.rotation.y = ent.facingY;

        const { leftLeg, rightLeg, leftArm, rightArm, ringMat } = mesh.userData;
        if (ent.isMoving) {
          const swing = Math.sin(ent.walkPhase) * 0.52;
          leftLeg.rotation.x = swing;
          rightLeg.rotation.x = -swing;
          if (cfg.id !== 'warehouse') {
            leftArm.rotation.x = -swing * 0.7;
            rightArm.rotation.x = swing * 0.7;
          }
        } else {
          leftLeg.rotation.x *= 0.82;
          rightLeg.rotation.x *= 0.82;
          if (cfg.id !== 'warehouse') {
            leftArm.rotation.x *= 0.82;
            rightArm.rotation.x *= 0.82;
          }
        }

        const waitSec = Math.max(0, engine.simTimeSec - ent.arrivalTimeSec);
        if (ent.state === 'exiting' || ent.state === 'at_desk') {
          ringMat.color.setHex(0x10b981);
        } else if (waitSec > engine.slaThresholdSec) {
          ringMat.color.setHex(0xef4444);
        } else if (waitSec > engine.slaThresholdSec * 0.55) {
          ringMat.color.setHex(0xf59e0b);
        } else {
          ringMat.color.setHex(0x38bdf8);
        }
      }

      for (const [id, mesh] of st.humanMeshes.entries()) {
        if (!activeIds.has(id)) {
          humanGroup.remove(mesh);
          st.humanMeshes.delete(id);
        }
      }

      const o = st.orbit;
      o.theta += (o.desiredTheta - o.theta) * 0.1;
      o.phi += (o.desiredPhi - o.phi) * 0.1;
      o.radius += (o.desiredRadius - o.radius) * 0.1;
      o.target.lerp(o.desiredTarget, 0.1);

      camera.position.x = o.target.x + o.radius * Math.sin(o.phi) * Math.sin(o.theta);
      camera.position.y = Math.max(1.2, o.target.y + o.radius * Math.cos(o.phi));
      camera.position.z = o.target.z + o.radius * Math.sin(o.phi) * Math.cos(o.theta);
      camera.lookAt(o.target);

      renderer.render(scene, camera);

      uiSyncAccum += dtReal;
      if (uiSyncAccum >= 0.25) {
        uiSyncAccum = 0;
        setMetrics(engine.getMetrics());
        setHistory([...engine.history]);
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('wheel', onWheel);
      domEl.removeEventListener('contextmenu', onContext);
      window.removeEventListener('resize', onResize);
      resizeObserver.disconnect();
      renderer.dispose();
      if (domEl.parentNode) domEl.parentNode.removeChild(domEl);
    };
  }, []);

  const handleGenerateWorld = async () => {
    setIsGenerating(true);
    let nextConfig = parseWorldPromptLocally(studioPrompt);
    let sourceLabel = 'Local Engine';

    if (apiKey.trim()) {
      try {
        const { parsed, usedModel } = await callOpenRouter({
          apiKey,
          model: aiModel,
          systemPrompt:
            'You convert a facility description into a strict JSON simulation config. Return ONLY JSON: {"domainId": "airport"|"railway"|"hospital"|"warehouse", "name": string, "arrivalRatePerHour": number (60-7000), "avgServiceTimeSec": number (6-120), "deskCount": number (2-24), "slaThresholdSec": number (45-300)}.',
          userPrompt: studioPrompt,
        });
        const base = DOMAIN_BLUEPRINTS[parsed.domainId] || nextConfig;
        nextConfig = {
          ...base,
          name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : base.name,
          arrivalRatePerHour: Math.max(60, Math.min(7000, Number(parsed.arrivalRatePerHour) || base.arrivalRatePerHour)),
          avgServiceTimeSec: Math.max(6, Math.min(120, Number(parsed.avgServiceTimeSec) || base.avgServiceTimeSec)),
          deskCount: Math.max(2, Math.min(24, Math.round(Number(parsed.deskCount) || base.deskCount))),
          slaThresholdSec: Math.max(45, Math.min(300, Number(parsed.slaThresholdSec) || base.slaThresholdSec)),
        };
        sourceLabel = `OpenRouter (${usedModel})`;
        setLastAiTrace({
          flow: 'World Generation',
          source: sourceLabel,
          input: studioPrompt,
          output: parsed,
        });
      } catch (err: any) {
        pushLog(`OpenRouter fallback (${err.message}) — used local parser`, 'Fallback');
      }
    } else {
      setLastAiTrace({
        flow: 'World Generation',
        source: 'Local Engine',
        input: studioPrompt,
        output: {
          domainId: nextConfig.id,
          name: nextConfig.name,
          arrivalRatePerHour: nextConfig.arrivalRatePerHour,
          avgServiceTimeSec: nextConfig.avgServiceTimeSec,
          deskCount: nextConfig.deskCount,
        },
      });
    }

    setWorldConfig(nextConfig);
    engineRef.current!.loadConfig(nextConfig);
    setMetrics(engineRef.current!.getMetrics());
    setHistory([]);
    setAnalysis(null);
    setImpactSnapshot(null);
    setShowStudio(false);
    setIsGenerating(false);
    pushLog(`Synthesized ${nextConfig.name} (${nextConfig.deskCount} ${nextConfig.deskLabel.toLowerCase()}s)`, sourceLabel);
  };

  const handleRunCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = commandInput.trim();
    if (!text || isCommandBusy) return;
    setIsCommandBusy(true);
    setCommandInput('');

    const currentMetrics = engineRef.current!.getMetrics();
    let result = parseCommandLocally(text, currentMetrics);
    let sourceLabel = 'Local Engine';

    if (apiKey.trim()) {
      try {
        const { parsed, usedModel } = await callOpenRouter({
          apiKey,
          model: aiModel,
          systemPrompt:
            'You translate live simulation commands into a strict JSON patch. Return ONLY JSON: {"summary": string, "patch": {"arrivalRatePerHour"?: number (60-7000), "avgServiceTimeSec"?: number (6-120), "deskCount"?: number (2-24), "openAllDesks"?: boolean, "closeCount"?: number, "deskStatuses"?: ("open"|"closed")[]}}. Never invent metrics.',
          userPrompt: `Current state: ${JSON.stringify(currentMetrics)}. User command: "${text}"`,
        });
        if (parsed && parsed.patch) {
          result = { summary: parsed.summary || text, patch: parsed.patch };
          sourceLabel = `OpenRouter (${usedModel})`;
        }
      } catch (err: any) {
        pushLog(`Command fallback (${err.message})`, 'Fallback');
      }
    }

    engineRef.current!.applyPatch(result.patch);
    setMetrics(engineRef.current!.getMetrics());
    setLastAiTrace({
      flow: 'Live Intervention',
      source: sourceLabel,
      input: text,
      output: result,
    });
    pushLog(result.summary, sourceLabel);
    setIsCommandBusy(false);
  };

  const handleAnalyze = async () => {
    setIsAnalyzing(true);
    setActiveTab('analyst');
    setInspectorOpen(true);

    const currentMetrics = engineRef.current!.getMetrics();
    let report = runLocalBottleneckAnalysis(currentMetrics, worldConfig);
    let sourceLabel = 'Local Engine';

    if (apiKey.trim()) {
      try {
        const { parsed, usedModel } = await callOpenRouter({
          apiKey,
          model: aiModel,
          systemPrompt:
            'You are a grounded queueing-theory and operations bottleneck analyst. Analyze ONLY the measured simulation metrics and Erlang-C queueing model (rho, probWaitPct, analyticalWaitSec) provided. Always recommend 2-3 extra stations above raw theoretical demand for operational redundancy and surge protection (capped at 24). Return ONLY JSON: {"severity": "healthy"|"warning"|"critical", "headline": string, "recommendation": string, "suggestedDesks": number (2-24), "fixPatch": {"deskCount"?: number (2-24), "openAllDesks"?: boolean, "avgServiceTimeSec"?: number (6-120)}}. Never contradict the numbers.',
          userPrompt: `Facility: ${worldConfig.name} (${worldConfig.deskLabel}s). Minimum redundant target: ${report.suggestedDesks} ${worldConfig.deskLabel.toLowerCase()}s. Telemetry & Erlang-C Model: ${JSON.stringify(currentMetrics)}`,
        });
        if (parsed && parsed.headline && parsed.fixPatch) {
          const enforcedDesks = Math.min(
            24,
            Math.max(report.suggestedDesks, Math.round(Number(parsed.suggestedDesks) || report.suggestedDesks))
          );
          const nextFixPatch = { ...parsed.fixPatch };
          if (enforcedDesks > currentMetrics.totalDesks) {
            nextFixPatch.deskCount = Math.min(
              24,
              Math.max(enforcedDesks, Math.round(Number(nextFixPatch.deskCount) || enforcedDesks))
            );
            nextFixPatch.openAllDesks = true;
          }
          report = {
            ...report,
            severity: parsed.severity || report.severity,
            headline: parsed.headline,
            recommendation: parsed.recommendation || report.recommendation,
            suggestedDesks: enforcedDesks,
            fixPatch: nextFixPatch,
          };
          sourceLabel = `OpenRouter (${usedModel})`;
        }
      } catch (err: any) {
        pushLog(`Analyst fallback (${err.message})`, 'Fallback');
      }
    }

    setAnalysis({ ...report, source: sourceLabel });
    setLastAiTrace({
      flow: 'Bottleneck Analysis',
      source: sourceLabel,
      input: currentMetrics,
      output: report,
    });
    pushLog(`Analyzed bottleneck: ${report.headline}`, sourceLabel);
    setIsAnalyzing(false);
  };

  const handleApplyFix = () => {
    if (!analysis || !analysis.fixPatch) return;
    const before = engineRef.current!.getMetrics();
    setImpactSnapshot({
      appliedAtSimSec: before.simTimeSec,
      beforeWait: before.avgWaitSec,
      beforeQueue: before.queueLength,
      beforeThroughput: before.throughputPerHour,
    });
    engineRef.current!.applyPatch(analysis.fixPatch);
    setMetrics(engineRef.current!.getMetrics());
    pushLog('Applied recommended fix live', analysis.source || 'Analyst');
  };

  const triggerScenario = (type: 'surge' | 'outage' | 'open_all' | 'normal') => {
    const engine = engineRef.current!;
    if (type === 'surge') {
      engine.applyPatch({ surgeAdd: 600 });
      pushLog('Triggered +600/hr arrival surge', 'Scenario');
    } else if (type === 'outage') {
      engine.applyPatch({ closeCount: 2 });
      pushLog(`Closed 2 ${worldConfig.deskLabel.toLowerCase()}s for outage`, 'Scenario');
    } else if (type === 'open_all') {
      engine.applyPatch({ openAllDesks: true });
      pushLog(`Opened all ${worldConfig.deskLabel.toLowerCase()}s`, 'Scenario');
    } else if (type === 'normal') {
      engine.applyPatch({
        arrivalRatePerHour: worldConfig.arrivalRatePerHour,
        avgServiceTimeSec: worldConfig.avgServiceTimeSec,
        openAllDesks: true,
      });
      pushLog('Restored nominal flow parameters', 'Scenario');
    }
    setMetrics(engine.getMetrics());
  };

  const handleSaveAiSettings = () => {
    setApiKey(draftKey.trim());
    setAiModel(draftModel.trim() || 'openrouter/free');
    try {
      localStorage.setItem('parallax_openrouter_key', draftKey.trim());
      localStorage.setItem('parallax_openrouter_model', draftModel.trim() || 'openrouter/free');
    } catch {}
    setShowAiModal(false);
    pushLog(
      draftKey.trim()
        ? `Connected OpenRouter (${draftModel.trim() || 'openrouter/free'})`
        : 'Switched to Local Engine mode',
      'System'
    );
  };

  const copyTraceToClipboard = () => {
    if (!lastAiTrace) return;
    navigator.clipboard?.writeText(JSON.stringify(lastAiTrace, null, 2));
    setCopiedTrace(true);
    setTimeout(() => setCopiedTrace(false), 1800);
  };

  const simClock = useMemo(() => {
    const m = Math.floor(metrics.simTimeSec / 60);
    const s = metrics.simTimeSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }, [metrics.simTimeSec]);

  const impactDeltas = useMemo(() => {
    if (!impactSnapshot) return null;
    const elapsed = Math.max(0, metrics.simTimeSec - impactSnapshot.appliedAtSimSec);
    const pct = (before: number, after: number) => {
      if (before <= 0) return after > 0 ? 100 : 0;
      return Math.round(((after - before) / before) * 100);
    };
    return {
      elapsed,
      waitPct: pct(impactSnapshot.beforeWait, metrics.avgWaitSec),
      queuePct: pct(impactSnapshot.beforeQueue, metrics.queueLength),
      throughputPct: pct(impactSnapshot.beforeThroughput, metrics.throughputPerHour),
    };
  }, [impactSnapshot, metrics]);

  return (
    <div
      className="relative w-full h-screen overflow-hidden bg-slate-100 select-none text-slate-100"
      style={{ fontFamily: "'Libre Franklin', sans-serif", position: 'relative', width: '100vw', height: '100vh' }}
    >
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      />

      <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-slate-950/80 backdrop-blur-xl border border-white/10 shadow-xl">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-400 to-indigo-600 flex items-center justify-center shadow-inner">
              <Layers className="w-4 h-4 text-white" />
            </div>
            <div>
              <h1
                className="text-base font-bold leading-none tracking-tight text-white"
                style={{ fontFamily: "'Playfair Display', serif" }}
              >
                Parallax
              </h1>
              <p className="text-[11px] text-slate-400 leading-tight mt-0.5">{worldConfig.name}</p>
            </div>
          </div>

          <button
            onClick={() => setShowStudio(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-slate-950/75 hover:bg-slate-900 backdrop-blur-xl border border-white/10 text-xs font-medium text-slate-100 shadow-lg transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-sky-400" />
            New World
          </button>

          <button
            onClick={() => {
              setDraftKey(apiKey);
              setDraftModel(aiModel);
              setShowAiModal(true);
            }}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-2xl backdrop-blur-xl border text-xs font-medium shadow-lg transition cursor-pointer ${
              apiKey.trim()
                ? 'bg-emerald-950/80 border-emerald-400/30 text-emerald-200 hover:bg-emerald-900/80'
                : 'bg-slate-950/75 border-white/10 text-slate-200 hover:bg-slate-900'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${apiKey.trim() ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
            <Key className="w-3.5 h-3.5" />
            {apiKey.trim() ? 'OpenRouter Live' : 'Connect AI'}
          </button>
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl bg-slate-950/80 backdrop-blur-xl border border-white/10 shadow-xl pointer-events-auto">
          <div className="flex items-center gap-1.5 px-2 text-xs font-mono text-sky-300">
            <Clock className="w-3.5 h-3.5" />
            {simClock}
          </div>
          <button
            onClick={() => setIsPlaying((p) => !p)}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          {[1, 2, 5, 10].map((sp) => (
            <button
              key={sp}
              onClick={() => setSimSpeed(sp)}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                simSpeed === sp ? 'bg-sky-500 text-white' : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              {sp}x
            </button>
          ))}
          <button
            onClick={() => {
              engineRef.current!.loadConfig(worldConfig);
              setMetrics(engineRef.current!.getMetrics());
              setHistory([]);
              setImpactSnapshot(null);
            }}
            className="p-1.5 rounded-xl text-slate-300 hover:bg-white/10 transition cursor-pointer"
            title="Reset Simulation"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setInspectorOpen((o) => !o)}
            className="p-1.5 rounded-xl text-slate-300 hover:bg-white/10 transition cursor-pointer"
            title="Toggle Inspector"
          >
            {inspectorOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      <div className="absolute top-20 left-3 z-20 hidden md:flex flex-col gap-1 p-1.5 rounded-2xl bg-slate-950/75 backdrop-blur-xl border border-white/10 shadow-xl">
        <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          <Camera className="w-3 h-3 text-sky-400" />
          Camera
        </div>
        {(Object.entries(CAMERA_PRESETS) as [keyof typeof CAMERA_PRESETS, (typeof CAMERA_PRESETS)['isometric']][]).map(
          ([key, preset]) => (
            <button
              key={key}
              onClick={() => selectCameraPreset(key)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-medium text-left transition cursor-pointer ${
                activeCam === key ? 'bg-white text-slate-950' : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              {preset.label}
            </button>
          )
        )}
      </div>

      {inspectorOpen && (
        <div className="absolute top-20 right-3 z-20 w-[330px] max-h-[calc(100vh-145px)] flex flex-col rounded-3xl bg-slate-950/85 backdrop-blur-2xl border border-white/10 shadow-2xl overflow-hidden">
          <div className="grid grid-cols-3 gap-1 p-1.5 bg-white/5 border-b border-white/10">
            {[
              { id: 'telemetry' as const, label: 'Telemetry', icon: Activity },
              { id: 'controls' as const, label: 'Controls', icon: Sliders },
              { id: 'analyst' as const, label: 'Analyst', icon: Cpu },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-2xl text-xs font-semibold transition cursor-pointer ${
                    activeTab === tab.id ? 'bg-white text-slate-950 shadow' : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="p-3.5 overflow-y-auto space-y-3.5 text-xs">
            {activeTab === 'telemetry' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-2xl bg-white/5 border border-white/10">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">Avg Wait</div>
                    <div
                      className={`text-xl font-bold mt-0.5 ${
                        metrics.avgWaitSec > metrics.slaThresholdSec ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {metrics.avgWaitSec}s
                    </div>
                    <div className="text-[10px] text-slate-400">SLA {metrics.slaThresholdSec}s</div>
                  </div>
                  <div className="p-2.5 rounded-2xl bg-white/5 border border-white/10">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">Active Queue</div>
                    <div className="text-xl font-bold text-white mt-0.5">{metrics.queueLength}</div>
                    <div className="text-[10px] text-slate-400">{worldConfig.entityLabel} waiting</div>
                  </div>
                  <div className="p-2.5 rounded-2xl bg-white/5 border border-white/10">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">Throughput</div>
                    <div className="text-xl font-bold text-sky-400 mt-0.5">{metrics.throughputPerHour}/h</div>
                    <div className="text-[10px] text-slate-400">Cap {metrics.maxCapacityPerHour}/h</div>
                  </div>
                  <div className="p-2.5 rounded-2xl bg-white/5 border border-white/10">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      {worldConfig.deskLabel}s Open
                    </div>
                    <div className="text-xl font-bold text-amber-300 mt-0.5">
                      {metrics.openDesks}/{metrics.totalDesks}
                    </div>
                    <div className="text-[10px] text-slate-400">{metrics.utilizationPct}% utilized</div>
                  </div>
                </div>

                {metrics.queueModel && (
                  <div className="p-2.5 rounded-2xl bg-indigo-500/10 border border-indigo-400/25 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                        {metrics.queueModel.regime} · Erlang-C Model
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                          metrics.queueModel.stable
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {metrics.queueModel.stable ? 'Stable (ρ < 1)' : 'Unstable (ρ ≥ 1)'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-center">
                      <div className="p-1.5 rounded-xl bg-slate-950/60">
                        <div className="text-[9px] text-slate-400">Intensity ρ</div>
                        <div
                          className={`text-xs font-mono font-bold ${
                            metrics.queueModel.rho >= 1
                              ? 'text-rose-400'
                              : metrics.queueModel.rho > 0.85
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                          }`}
                        >
                          {metrics.queueModel.rho}
                        </div>
                      </div>
                      <div className="p-1.5 rounded-xl bg-slate-950/60">
                        <div className="text-[9px] text-slate-400">Wait Prob Pw</div>
                        <div className="text-xs font-mono font-bold text-sky-300">
                          {metrics.queueModel.probWaitPct}%
                        </div>
                      </div>
                      <div className="p-1.5 rounded-xl bg-slate-950/60">
                        <div className="text-[9px] text-slate-400">Theory Wq</div>
                        <div className="text-xs font-mono font-bold text-white">
                          {metrics.queueModel.analyticalWaitSec !== null
                            ? `${metrics.queueModel.analyticalWaitSec}s`
                            : '∞'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400 px-0.5">
                      <span>
                        λ = {metrics.queueModel.lambdaPerMin}/m · μ = {metrics.queueModel.muPerMin}/m
                      </span>
                      <span>
                        Lq = {metrics.queueModel.analyticalQueueLen !== null ? metrics.queueModel.analyticalQueueLen : '∞'}
                      </span>
                    </div>
                  </div>
                )}

                {impactDeltas && (
                  <div className="p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/30 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-emerald-300">Post-Fix Wait Delta</span>
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                        impactDeltas.waitPct <= 0 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {impactDeltas.waitPct > 0 ? '+' : ''}
                      {impactDeltas.waitPct}%
                    </span>
                  </div>
                )}

                <div className="p-2.5 rounded-2xl bg-white/5 border border-white/10">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Live Wait & Queue Trend
                    </span>
                    <TrendingUp className="w-3.5 h-3.5 text-sky-400" />
                  </div>
                  <div className="h-32 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={history}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                        <XAxis dataKey="t" tick={{ fontSize: 9, fill: '#94a3b8' }} hide />
                        <YAxis tick={{ fontSize: 9, fill: '#94a3b8' }} width={26} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            border: '1px solid rgba(255,255,255,0.1)',
                            borderRadius: '10px',
                            fontSize: '11px',
                          }}
                        />
                        <Area type="monotone" dataKey="wait" stroke="#38bdf8" fill="#38bdf8" fillOpacity={0.2} name="Wait (s)" />
                        <Area type="monotone" dataKey="queue" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.15} name="Queue" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Live Event Log</div>
                  <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                    {eventLog.length === 0 ? (
                      <div className="text-[11px] text-slate-500 italic">No interventions logged yet.</div>
                    ) : (
                      eventLog.slice(0, 6).map((item) => (
                        <div key={item.id} className="px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/5 text-[11px]">
                          <div className="flex items-center justify-between text-[9px] text-slate-400">
                            <span className="font-semibold text-sky-300">{item.source}</span>
                            <span>{item.time}</span>
                          </div>
                          <div className="text-slate-200 mt-0.5">{item.text}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}

            {activeTab === 'controls' && (
              <>
                <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-200">{worldConfig.deskLabel} Capacity Meter</span>
                    <span className="font-mono font-bold text-sky-400">{metrics.totalDesks} / 24</span>
                  </div>
                  <div className="grid grid-cols-8 gap-1">
                    {Array.from({ length: 24 }, (_, idx) => {
                      const n = idx + 1;
                      const active = n <= metrics.totalDesks;
                      return (
                        <button
                          key={n}
                          onClick={() => {
                            if (n < 2) return;
                            engineRef.current!.setDeskCount(n);
                            setMetrics(engineRef.current!.getMetrics());
                            pushLog(`Adjusted physical capacity to ${n} ${worldConfig.deskLabel.toLowerCase()}s`, 'Manual');
                          }}
                          className={`h-6 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                            active
                              ? 'bg-sky-500 text-white shadow-sm'
                              : n < 2
                              ? 'bg-white/10 text-slate-500 cursor-not-allowed'
                              : 'bg-white/10 text-slate-400 hover:bg-white/20'
                          }`}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-300">Queueing Model Regime</span>
                      <span className="font-mono font-bold text-indigo-300">{metrics.queueRegime}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { id: 'M/M/c', sub: 'Markovian' },
                        { id: 'M/E2/c', sub: 'Erlang-2' },
                        { id: 'M/D/c', sub: 'Deterministic' },
                      ].map((r) => (
                        <button
                          key={r.id}
                          onClick={() => {
                            engineRef.current!.applyPatch({ queueRegime: r.id });
                            setMetrics(engineRef.current!.getMetrics());
                            pushLog(`Switched queueing model to ${r.id} (${r.sub})`, 'Manual');
                          }}
                          className={`py-1.5 px-1 rounded-xl border text-center transition cursor-pointer ${
                            metrics.queueRegime === r.id
                              ? 'bg-indigo-500/25 border-indigo-400 text-white'
                              : 'bg-white/5 border-white/10 text-slate-400 hover:bg-white/10'
                          }`}
                        >
                          <div className="text-[11px] font-mono font-bold">{r.id}</div>
                          <div className="text-[9px] opacity-75">{r.sub}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-300">Arrival Rate</span>
                      <span className="font-mono font-bold text-white">{metrics.arrivalRatePerHour}/hr</span>
                    </div>
                    <input
                      type="range"
                      min={60}
                      max={7000}
                      step={50}
                      value={metrics.arrivalRatePerHour}
                      onChange={(e) => {
                        engineRef.current!.applyPatch({ arrivalRatePerHour: Number(e.target.value) });
                        setMetrics(engineRef.current!.getMetrics());
                      }}
                      className="w-full accent-sky-400 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-300">Avg Service Time</span>
                      <span className="font-mono font-bold text-white">{metrics.avgServiceTimeSec}s</span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={110}
                      step={1}
                      value={metrics.avgServiceTimeSec}
                      onChange={(e) => {
                        engineRef.current!.applyPatch({ avgServiceTimeSec: Number(e.target.value) });
                        setMetrics(engineRef.current!.getMetrics());
                      }}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Individual {worldConfig.deskLabel} Toggles
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {metrics.deskStatuses.map((status, idx) => (
                      <button
                        key={idx}
                        onClick={() => {
                          const next = [...metrics.deskStatuses];
                          next[idx] = status === 'open' ? 'closed' : 'open';
                          engineRef.current!.applyPatch({ deskStatuses: next });
                          setMetrics(engineRef.current!.getMetrics());
                        }}
                        className={`flex items-center justify-between px-2.5 py-2 rounded-xl border text-[11px] font-medium transition cursor-pointer ${
                          status === 'open'
                            ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                            : 'bg-rose-500/15 border-rose-400/30 text-rose-200'
                        }`}
                      >
                        <span>
                          {worldConfig.deskLabel} {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="uppercase text-[9px] font-bold">{status}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {activeTab === 'analyst' && (
              <>
                <button
                  onClick={handleAnalyze}
                  disabled={isAnalyzing}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-500 hover:from-sky-400 hover:to-indigo-400 text-white font-semibold shadow-lg transition cursor-pointer disabled:opacity-60"
                >
                  {isAnalyzing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {isAnalyzing ? 'Analyzing Live Telemetry...' : 'Run Bottleneck Analysis'}
                </button>

                {analysis && (
                  <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          analysis.severity === 'critical'
                            ? 'bg-rose-500/20 text-rose-300'
                            : analysis.severity === 'warning'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {analysis.severity === 'healthy' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <AlertTriangle className="w-3 h-3" />
                        )}
                        {analysis.severity}
                      </span>
                      <span className="text-[10px] text-sky-300 font-medium truncate max-w-[160px]">
                        {analysis.source}
                      </span>
                    </div>

                    <div className="font-semibold text-sm text-white leading-snug">{analysis.headline}</div>
                    <div className="text-[11px] text-slate-400">
                      Demand-to-capacity ratio: <span className="text-white font-semibold">{analysis.demandRatio}x</span> ·
                      Suggested {worldConfig.deskLabel.toLowerCase()}s:{' '}
                      <span className="text-sky-300 font-semibold">{analysis.suggestedDesks}</span>
                    </div>
                    <p className="text-slate-200 leading-relaxed text-[11.5px]">{analysis.recommendation}</p>

                    <button
                      onClick={handleApplyFix}
                      className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold transition cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      Apply Recommended Fix Live
                    </button>
                  </div>
                )}

                {impactSnapshot && impactDeltas && (
                  <div className="p-3 rounded-2xl bg-slate-900/90 border border-emerald-400/25 space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                          Before vs. After Impact
                        </div>
                        <div className="text-[10px] text-slate-400">+{impactDeltas.elapsed}s simulated since fix</div>
                      </div>
                      <button
                        onClick={() => setImpactSnapshot(null)}
                        className="p-1 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Avg Wait</span>
                        <div className="flex items-center gap-1.5 font-mono">
                          <span>{impactSnapshot.beforeWait}s</span>
                          <ArrowRight className="w-3 h-3 text-slate-500" />
                          <span className="font-bold text-white">{metrics.avgWaitSec}s</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              impactDeltas.waitPct <= 0 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {impactDeltas.waitPct > 0 ? '+' : ''}
                            {impactDeltas.waitPct}%
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Queue</span>
                        <div className="flex items-center gap-1.5 font-mono">
                          <span>{impactSnapshot.beforeQueue}</span>
                          <ArrowRight className="w-3 h-3 text-slate-500" />
                          <span className="font-bold text-white">{metrics.queueLength}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              impactDeltas.queuePct <= 0 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {impactDeltas.queuePct > 0 ? '+' : ''}
                            {impactDeltas.queuePct}%
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Throughput</span>
                        <div className="flex items-center gap-1.5 font-mono">
                          <span>{impactSnapshot.beforeThroughput}/h</span>
                          <ArrowRight className="w-3 h-3 text-slate-500" />
                          <span className="font-bold text-white">{metrics.throughputPerHour}/h</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              impactDeltas.throughputPct >= 0
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {impactDeltas.throughputPct > 0 ? '+' : ''}
                            {impactDeltas.throughputPct}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {lastAiTrace && (
                  <div className="rounded-2xl bg-white/5 border border-white/10 overflow-hidden">
                    <button
                      onClick={() => setShowJsonTrace((s) => !s)}
                      className="w-full flex items-center justify-between px-3 py-2.5 text-left hover:bg-white/5 transition cursor-pointer"
                    >
                      <div>
                        <div className="text-[11px] font-semibold text-slate-200">AI Input / Output JSON</div>
                        <div className="text-[10px] text-slate-400">{lastAiTrace.flow}</div>
                      </div>
                      {showJsonTrace ? (
                        <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </button>
                    {showJsonTrace && (
                      <div className="px-3 pb-3 space-y-2 border-t border-white/10 pt-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-sky-300 font-mono">{lastAiTrace.source}</span>
                          <button
                            onClick={copyTraceToClipboard}
                            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-medium text-white cursor-pointer"
                          >
                            {copiedTrace ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            {copiedTrace ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <pre className="p-2 rounded-xl bg-slate-950 text-[10px] text-emerald-300 font-mono overflow-x-auto max-h-44">
                          {JSON.stringify(lastAiTrace, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[94%] max-w-2xl flex flex-col items-center gap-2 pointer-events-none">
        <div className="flex flex-wrap items-center justify-center gap-1.5 pointer-events-auto">
          <button
            onClick={() => triggerScenario('surge')}
            className="px-3 py-1.5 rounded-full bg-slate-950/80 hover:bg-slate-900 backdrop-blur-xl border border-white/10 text-[11px] font-medium text-rose-300 shadow cursor-pointer transition"
          >
            ⚡ Surge (+600/hr)
          </button>
          <button
            onClick={() => triggerScenario('outage')}
            className="px-3 py-1.5 rounded-full bg-slate-950/80 hover:bg-slate-900 backdrop-blur-xl border border-white/10 text-[11px] font-medium text-amber-300 shadow cursor-pointer transition"
          >
            ⚠ Outage (Close 2)
          </button>
          <button
            onClick={() => triggerScenario('open_all')}
            className="px-3 py-1.5 rounded-full bg-slate-950/80 hover:bg-slate-900 backdrop-blur-xl border border-white/10 text-[11px] font-medium text-emerald-300 shadow cursor-pointer transition"
          >
            ✓ Open All {worldConfig.deskLabel}s
          </button>
          <button
            onClick={() => triggerScenario('normal')}
            className="px-3 py-1.5 rounded-full bg-slate-950/80 hover:bg-slate-900 backdrop-blur-xl border border-white/10 text-[11px] font-medium text-sky-300 shadow cursor-pointer transition"
          >
            ↺ Normal Flow
          </button>
        </div>

        <form
          onSubmit={handleRunCommand}
          className="w-full flex items-center gap-2 p-1.5 pl-4 rounded-full bg-slate-950/85 backdrop-blur-2xl border border-white/15 shadow-2xl pointer-events-auto"
        >
          <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder={`Live command: "Double traffic", "Add 2 ${worldConfig.deskLabel.toLowerCase()}s", "Close ${worldConfig.deskLabel} 2"`}
            className="flex-1 bg-transparent text-xs text-white placeholder-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAnalyze}
            className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/30 text-[11px] font-semibold text-indigo-200 transition cursor-pointer"
          >
            <Cpu className="w-3.5 h-3.5" />
            Analyze
          </button>
          <button
            type="submit"
            disabled={isCommandBusy}
            className="p-2 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 transition cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>

      {showStudio && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-slate-950/92 border border-white/15 shadow-2xl p-6 md:p-8 space-y-6">
            <div className="flex items-start justify-between">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/15 border border-sky-400/30 text-[10px] font-semibold uppercase tracking-widest text-sky-300 mb-2">
                  <Sparkles className="w-3 h-3" />
                  AI World Creation Studio
                </div>
                <h2
                  className="text-3xl font-bold text-white tracking-tight"
                  style={{ fontFamily: "'Playfair Display', serif" }}
                >
                  Parallax
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Describe any real-world service facility to synthesize an interactive 3D simulation.
                </p>
              </div>
              <button
                onClick={() => setShowStudio(false)}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Resume Current
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {Object.values(DOMAIN_BLUEPRINTS).map((bp) => (
                <button
                  key={bp.id}
                  onClick={() => {
                    setSelectedBlueprint(bp.id);
                    setStudioPrompt(bp.defaultPrompt);
                  }}
                  className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                    selectedBlueprint === bp.id
                      ? 'bg-sky-500/20 border-sky-400 text-white'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <div className="text-xs font-bold leading-tight">{bp.name}</div>
                  <div className="text-[10px] text-slate-400 mt-1">{bp.subtitle}</div>
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Environment Prompt
              </label>
              <textarea
                rows={3}
                value={studioPrompt}
                onChange={(e) => setStudioPrompt(e.target.value)}
                className="w-full p-3.5 rounded-2xl bg-slate-900 border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400 resize-none"
                placeholder="Describe arrival volume, number of stations, and processing time..."
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="text-[11px] text-slate-400">
                Engine:{' '}
                <span className="text-slate-200 font-medium">
                  {apiKey.trim() ? `OpenRouter (${aiModel})` : 'Local Deterministic Engine'}
                </span>
              </div>
              <button
                onClick={handleGenerateWorld}
                disabled={isGenerating}
                className="flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-500 hover:from-sky-400 hover:to-indigo-400 text-white text-sm font-bold shadow-xl transition cursor-pointer disabled:opacity-60"
              >
                {isGenerating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {isGenerating ? 'Synthesizing 3D World...' : 'Generate 3D Environment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showAiModal && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-slate-950 border border-white/15 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3
                className="text-xl font-bold text-white"
                style={{ fontFamily: "'Playfair Display', serif" }}
              >
                OpenRouter AI Settings
              </h3>
              <button
                onClick={() => setShowAiModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                OpenRouter API Key
              </label>
              <input
                type="password"
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                placeholder="sk-or-v1-..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
              />
              <p className="text-[10px] text-slate-500">
                Stored only in your browser localStorage. Leave blank to use the offline engine.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Model Preset
              </label>
              <select
                value={OPENROUTER_MODELS.some((m) => m.value === draftModel) ? draftModel : 'custom'}
                onChange={(e) => {
                  if (e.target.value !== 'custom') setDraftModel(e.target.value);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
              >
                {OPENROUTER_MODELS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
                <option value="custom">Custom Model Slug</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Model Slug (Editable)
              </label>
              <input
                type="text"
                value={draftModel}
                onChange={(e) => setDraftModel(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/15 text-xs font-mono text-sky-300 focus:outline-none focus:border-sky-400"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowAiModal(false)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveAiSettings}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
              >
                Save & Connect
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}