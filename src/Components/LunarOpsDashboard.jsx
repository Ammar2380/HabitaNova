/* LunarOps_Dashboard_React.jsx
Single-file React component showcasing 3 dashboards:
 - MissionOverview
 - PowerDashboard
 - WaterDashboard

Usage:
 - Drop this file into a React app configured with TailwindCSS.
 - Libraries used:
    npm install framer-motion recharts lucide-react
 - This component uses simulated telemetry -- replace the mock data sources
   with your real telemetry ingestion layer (WebSocket/MQTT/REST) as needed.
*/

import React, { useEffect, useState } from "react";
import { LineChart, Line, AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { AlertTriangle, Battery, Droplet, Play } from "lucide-react";
import { motion } from "framer-motion";

// ---------- Helper: mock telemetry ----------
function useMockTelemetry() {
  const [power, setPower] = useState({ generationKW: 42, loadKW: 36, batterySoC: 78, timestamp: Date.now() });
  const [water, setWater] = useState({ potableL: 3200, dailyConsumptionL: 240, recycledLday: 180, timestamp: Date.now() });
  const [history, setHistory] = useState({ power: [], water: [] });

  useEffect(() => {
    const iv = setInterval(() => {
      setPower(prev => {
        const genNoise = (Math.random() - 0.5) * 4;
        const loadNoise = (Math.random() - 0.5) * 3;
        const generationKW = Math.max(0, +(prev.generationKW + genNoise).toFixed(2));
        const loadKW = Math.max(0, +(prev.loadKW + loadNoise).toFixed(2));
        const socChange = +((prev.batterySoC - (loadKW - generationKW) * 0.02).toFixed(2));
        const batterySoC = Math.min(100, Math.max(0, socChange));
        const next = { generationKW, loadKW, batterySoC, timestamp: Date.now() };
        setHistory(h => ({ ...h, power: [...h.power.slice(-144), { ...next, t: new Date().toLocaleTimeString() }] }));
        return next;
      });

      setWater(prev => {
        const consNoise = (Math.random() - 0.5) * 10;
        const recycledNoise = (Math.random() - 0.5) * 6;
        const dailyConsumptionL = Math.max(50, +(prev.dailyConsumptionL + consNoise).toFixed(1));
        const recycledLday = Math.max(0, +(prev.recycledLday + recycledNoise).toFixed(1));
        const potableL = Math.max(0, +(prev.potableL - dailyConsumptionL / 24 + recycledLday / 24).toFixed(1));
        const next = { potableL, dailyConsumptionL, recycledLday, timestamp: Date.now() };
        setHistory(h => ({ ...h, water: [...h.water.slice(-144), { ...next, t: new Date().toLocaleTimeString() }] }));
        return next;
      });
    }, 3000);
    return () => clearInterval(iv);
  }, []);

  return { power, water, history };
}

// ---------- Small UI primitives ----------
function Tile({ title, value, unit, children, status = "normal" }) {
  const statusColor = status === "normal" ? "text-green-600" : status === "warn" ? "text-orange-500" : "text-red-600";
  return (
    <div className="bg-surface-100 dark:bg-slate-800 rounded-2xl p-4 shadow-sm border border-slate-200/40">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs text-slate-400">{title}</div>
          <div className={`text-2xl font-semibold ${statusColor}`}>{value}{unit ? ` ${unit}` : ''}</div>
        </div>
        <div className="text-sm text-slate-500">{children}</div>
      </div>
    </div>
  );
}

function ConfirmButton({ onConfirm, children, className = '' }) {
  const [asking, setAsking] = useState(false);
  return (
    <div>
      <button className={`px-3 py-1 rounded-md bg-slate-700 text-white ${className}`} onClick={() => setAsking(true)}>
        {children}
      </button>
      {asking && (
        <div className="mt-2 bg-slate-50 dark:bg-slate-900 p-3 rounded shadow">
          <div className="text-sm">Confirm action?</div>
          <div className="mt-2 flex gap-2">
            <button onClick={() => { onConfirm(); setAsking(false); }} className="px-2 py-1 bg-red-600 text-white rounded">Yes</button>
            <button onClick={() => setAsking(false)} className="px-2 py-1 bg-gray-200 rounded">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- Dashboard components ----------
function MissionOverview({ power, water }) {
  const energyMargin = +(power.generationKW - power.loadKW).toFixed(2);
  const daysPotable = +(water.potableL / Math.max(1, water.dailyConsumptionL)).toFixed(1);
  const status = energyMargin < -5 || daysPotable < 5 ? 'warn' : 'normal';

  return (
    <div className="col-span-12 lg:col-span-4 space-y-4">
      <div className="rounded-2xl p-4 bg-gradient-to-br from-slate-50 to-white dark:from-slate-800 dark:to-slate-700 shadow">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm text-slate-500">Mission Overview</div>
            <div className="text-xl font-bold">Elysium Base — Command Summary</div>
            <div className="text-xs text-slate-400">Last update: {new Date(power.timestamp).toLocaleTimeString()}</div>
          </div>
          <div className="text-right">
            <div className={`text-lg font-semibold ${status === 'normal' ? 'text-green-600' : 'text-orange-500'}`}>Status: {status === 'normal' ? 'Nominal' : 'Attention'}</div>
            <div className="text-sm text-slate-400">Crew: 6 | Local Sol: 124</div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <Tile title="Energy margin" value={energyMargin} unit="kW" status={energyMargin < 0 ? 'warn' : 'normal'}>
            <div className="text-xs">Gen {power.generationKW}kW · Load {power.loadKW}kW</div>
          </Tile>
          <Tile title="Potable water" value={Math.round(water.potableL)} unit="L" status={daysPotable < 5 ? 'warn' : 'normal'}>
            <div className="text-xs">{daysPotable} days at current rate</div>
          </Tile>
          <Tile title="Battery SoC" value={`${power.batterySoC}%`} status={power.batterySoC < 30 ? 'warn' : 'normal'}>
            <Battery className="w-5 h-5" />
          </Tile>
          <Tile title="Recycled water/day" value={Math.round(water.recycledLday)} unit="L/day">
            <Droplet className="w-5 h-5" />
          </Tile>
        </div>

        <div className="mt-4 flex gap-2">
          <button className="px-3 py-1 rounded bg-blue-600 text-white">Open Comm Log</button>
          <button className="px-3 py-1 rounded bg-slate-200">Open Incidents</button>
        </div>
      </div>

      <div className="rounded-2xl p-4 bg-surface-100">
        <div className="text-sm text-slate-500">Event Timeline (last 24h)</div>
        <ul className="mt-2 space-y-2 text-xs text-slate-600">
          <li>• {new Date().toLocaleTimeString()}: Scheduled EVA completed.</li>
          <li>• {new Date().toLocaleTimeString()}: Battery charge cycle initiated.</li>
          <li>• {new Date().toLocaleTimeString()}: Filter replacement logged (Water).</li>
        </ul>
      </div>
    </div>
  );
}

function PowerDashboard({ power, history, role }) {
  const data = history.power.length ? history.power : [{ t: new Date().toLocaleTimeString(), generationKW: power.generationKW, loadKW: power.loadKW }];
  const deficit = +(power.loadKW - power.generationKW).toFixed(2);

  function handleShedNonEssential() {
    alert('Non-essential loads shed (simulated) — operator: ' + role);
  }

  return (
    <div className="col-span-12 lg:col-span-4 space-y-4">
      <div className="rounded-2xl p-4 bg-surface-100">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-sm text-slate-500">Power</div>
            <div className="text-xl font-bold">Generation & Distribution</div>
          </div>
          <div className="text-right text-xs text-slate-400">Telemetry latency: ~3s</div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <Tile title="Generation" value={power.generationKW} unit="kW" />
          <Tile title="Load" value={power.loadKW} unit="kW" status={deficit > 5 ? 'warn' : 'normal'} />
          <Tile title="Battery SoC" value={`${power.batterySoC}%`} status={power.batterySoC < 30 ? 'warn' : 'normal'} />
          <Tile title="Net" value={+(power.generationKW - power.loadKW).toFixed(2)} unit="kW" status={power.generationKW < power.loadKW ? 'warn' : 'normal'} />
        </div>

        <div className="mt-4 h-44">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="t" minTickGap={20} />
              <YAxis />
              <Tooltip />
              <Line type="monotone" dataKey="generationKW" stroke="#2b6cb0" dot={false} />
              <Line type="monotone" dataKey="loadKW" stroke="#c05621" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-3 flex items-center justify-between">
          <div className="flex gap-2 items-center">
            <ConfirmButton onConfirm={handleShedNonEssential}><Play className="w-4 h-4 inline"/> Shed non-essential</ConfirmButton>
            <button className="px-3 py-1 rounded bg-slate-200">Open Single-line</button>
          </div>
          <div className="text-xs text-slate-500">Role: <span className="font-semibold">{role}</span></div>
        </div>
      </div>

      <div className="rounded-2xl p-4 bg-surface-100">
        <div className="text-sm text-slate-500">Alarms</div>
        <div className="mt-2 grid grid-cols-1 gap-2">
          {deficit > 5 ? (
            <div className="p-2 rounded bg-orange-50 text-orange-700 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5"/> Generation deficit {deficit}kW — recommend load-shed or dispatch battery.
            </div>
          ) : (
            <div className="p-2 rounded bg-green-50 text-green-700 flex items-center gap-2">All power systems nominal.</div>
          )}
        </div>
      </div>
    </div>
  );
}

function WaterDashboard({ water, history, role }) {
  const data = history.water.length ? history.water : [{ t: new Date().toLocaleTimeString(), potableL: water.potableL }];
  const daysPotable = +(water.potableL / Math.max(1, water.dailyConsumptionL)).toFixed(1);

  function handleStartPump() {
    alert('Pump start command sent (simulated) — operator: ' + role);
  }

  return (
    <div className="col-span-12 lg:col-span-4 space-y-4">
      <div className="rounded-2xl p-4 bg-surface-100">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-sm text-slate-500">Water</div>
            <div className="text-xl font-bold">Potable & Recycling</div>
          </div>
          <div className="text-right text-xs text-slate-400">Quality status: <span className="font-semibold">OK</span></div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <Tile title="Potable water" value={Math.round(water.potableL)} unit="L" status={daysPotable < 5 ? 'warn' : 'normal'} />
          <Tile title="Daily consumption" value={Math.round(water.dailyConsumptionL)} unit="L/day" />
          <Tile title="Recycled" value={Math.round(water.recycledLday)} unit="L/day" />
          <Tile title="Days remaining" value={daysPotable} unit="days" status={daysPotable < 5 ? 'warn' : 'normal'}>
            <div className="text-xs">Auto-alert at &lt; 3 days</div>
          </Tile>
        </div>

        <div className="mt-4 h-44">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="t" minTickGap={20} />
              <YAxis />
              <Tooltip />
              <Area type="monotone" dataKey="potableL" stroke="#1e40af" fillOpacity={0.2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-3 flex items-center justify-between">
          <div className="flex gap-2 items-center">
            <ConfirmButton onConfirm={handleStartPump}><Play className="w-4 h-4 inline"/> Start pump</ConfirmButton>
            <button className="px-3 py-1 rounded bg-slate-200">Open Q/C Logs</button>
          </div>
          <div className="text-xs text-slate-500">Role: <span className="font-semibold">{role}</span></div>
        </div>
      </div>

      <div className="rounded-2xl p-4 bg-surface-100">
        <div className="text-sm text-slate-500">Alerts & Maintenance</div>
        <div className="mt-2 text-xs text-slate-600">
          {daysPotable < 3 ? (
            <div className="text-red-600">Critical: Potable water &lt; 3 days. Initiate resupply plan and conserve.</div>
          ) : (
            <div>Next filter inspection scheduled in 12 days.</div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- Main exported component ----------
export default function LunarOpsDashboard() {
  const { power, water, history } = useMockTelemetry();
  const [role, setRole] = useState('operator'); // viewer | operator | engineer
  const [compact, setCompact] = useState(false);

  return (
    <div className="p-4 min-h-screen bg-gradient-to-b from-slate-50 to-white dark:from-slate-900 dark:to-slate-800 text-slate-900 dark:text-slate-100">
      <header className="mb-4 flex items-center justify-between">
        <div>
          <div className="text-2xl font-bold">LunarOps — Dashboard Suite</div>
          <div className="text-sm text-slate-400">Mission Elysium — Live telemetry (simulated)</div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-xs text-slate-400">Role</div>
          <select value={role} onChange={e => setRole(e.target.value)} className="px-2 py-1 rounded bg-white dark:bg-slate-700 border">
            <option value="viewer">Viewer</option>
            <option value="operator">Operator</option>
            <option value="engineer">Engineer</option>
          </select>
          <button onClick={() => setCompact(!compact)} className="px-2 py-1 rounded bg-slate-200">{compact ? 'Full' : 'Compact'}</button>
        </div>
      </header>

      <main className={`grid grid-cols-12 gap-4 ${compact ? 'text-sm' : 'text-base'}`}>
        <MissionOverview power={power} water={water} />
        <PowerDashboard power={power} history={history} role={role} />
        <WaterDashboard water={water} history={history} role={role} />

        {/* Analytics & Logs area (full-width) */}
        <div className="col-span-12">
          <div className="rounded-2xl p-4 bg-surface-100">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm text-slate-500">Analytics & Reports</div>
                <div className="text-lg font-semibold">Trends & Anomaly Detection</div>
              </div>
              <div className="text-xs text-slate-400">Export: CSV / JSON / PDF</div>
            </div>
            <div className="mt-4 text-slate-600 text-sm">This area is reserved for historical analytics, anomaly detection widgets, and longer-term forecasting. Connect to your time-series DB and ML engine to populate.</div>
          </div>
        </div>
      </main>

      <footer className="mt-6 text-xs text-slate-400">Telemetry simulated locally • Replace <i>useMockTelemetry</i> with your live feed (WebSocket/MQTT) • RBAC & audit hooks recommended.</footer>
    </div>
  );
}
