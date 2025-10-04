import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Users, Calendar, Home, CheckCircle, AlertCircle, Info, Download, Save, Layers, Trash2, GitCompare, X } from 'lucide-react';
import './App.css';
import html2canvas from 'html2canvas'; 
import Logo from './Components/LOGO.png'

const SCALE = 30; // pixels per meter
const HABITAT_HEIGHT = 2.5; // Meters, assumed deck height for converting Volume (m³) to Area (m²)

// Data derived from NASA document 20200002973.pdf (Defining the Required Net Habitable Volume)
const NHV_4C_AREA_MIN = 46.33; // 115.83 m³ / 2.5m (Total Minimum Net Habitable Volume for 4-Crew)

const ZONE_TYPES = {
    // minArea is the 4-Crew absolute minimum (m²) derived from the NASA volume data
    sleep: { name: 'Sleep Quarters', icon: '🛏', color: '#3B82F6', minArea: 5.58, noisy: false, category: 'private' },
    hygiene: { name: 'Hygiene', icon: '🚿', color: '#06B6D4', minArea: 1.74, noisy: false, category: 'private' },
    food: { name: 'Food Prep', icon: '🍽', color: '#10B981', minArea: 1.74, noisy: false, category: 'group' },
    exercise: { name: 'Exercise', icon: '🏃', color: '#F59E0B', minArea: 5.37, noisy: true, category: 'group' },
    medical: { name: 'Medical', icon: '💊', color: '#EF4444', minArea: 2.32, noisy: false, category: 'private' },
    maintenance: { name: 'Maintenance', icon: '🔧', color: '#8B5CF6', minArea: 1.93, noisy: true, category: 'group' },
    storage: { name: 'Storage', icon: '📦', color: '#6366F1', minArea: 2.40, noisy: false, category: 'group' },
    // ECLSS is often non-NHV, but we keep a reasonable floor area proxy
    environmental: { name: 'ECLSS', icon: '🌡', color: '#14B8A6', minArea: 12, noisy: true, category: 'group' }, 
    recreation: { name: 'Recreation', icon: '🎮', color: '#EC4899', minArea: 7.28, noisy: false, category: 'group' },
    command: { name: 'Command Center', icon: '🖥', color: '#0EA5E9', minArea: 1.37, noisy: false, category: 'private' },
};

// Refined Zoning Rules based on 20200002973.pdf (Health & Segregation)
const ZONING_RULES = {
    forbidden: [
        ['sleep', 'exercise'], 
        ['sleep', 'environmental'], 
        ['hygiene', 'food'], 
        ['maintenance', 'food'],
        ['medical', 'exercise'], // NEW: Critical health zone near vibration
        ['medical', 'environmental'], // NEW: Critical health zone near noise
    ],
    recommended: [
        ['medical', 'hygiene'],
        ['command', 'environmental'],
        ['sleep', 'storage'], 
        ['food', 'recreation'], // Common Galley/Wardroom adjacency
    ]
};

const DESTINATIONS = [
    { id: 'moon', name: 'Moon', duration: '14-30 days', icon: '🌙' },
    { id: 'mars', name: 'Mars', duration: '500-700 days', icon: '🔴' },
    { id: 'transit', name: 'Transit', duration: '180-300 days', icon: '🚀' },
];

const HABITAT_TYPES = [
    { id: 'metallic', name: 'Metallic (Rigid)', desc: 'Durable, predictable structure' },
    { id: 'inflatable', name: 'Inflatable', desc: 'Lightweight, expandable volume' },
    { id: 'surface', name: 'Surface-Built', desc: 'In-situ construction, radiation shielding' },
];

// Efficiency Factors based on 20190000847.pdf (Softgoods Inflatable Review)
const EFFICIENCY_FACTORS = {
    metallic: { massRatio: 1.0, packedVolumeRatio: 1.0 }, // Baseline (Rigid, High Mass/Volume)
    inflatable: { massRatio: 0.7, packedVolumeRatio: 0.25 }, // Approx 30% Mass savings, 75% launch volume savings
    surface: { massRatio: 0.5, packedVolumeRatio: 0.05 }, // Major savings due to ISRU
};

export default function SpaceHabitatDesigner() {
    const [step, setStep] = useState(1);
    const [floor, setFloor] = useState(1);
    const [config, setConfig] = useState({
        destination: 'moon',
        crewSize: 4,
        duration: 30,
        habitatType: 'inflatable',
        length: 15,
        diameter: 8,
        floors: 1,
    });
    const [zones, setZones] = useState([]); 
    const [selectedZone, setSelectedZone] = useState(null);
    const [draggedZone, setDraggedZone] = useState(null);
    const [layoutName, setLayoutName] = useState('');
    const [savedLayouts, setSavedLayouts] = useState({});
    const [showComparison, setShowComparison] = useState(false);
    
    const canvasRef = useRef(null);

    const totalVolume = Math.PI * Math.pow(config.diameter / 2, 2) * config.length;
    const totalArea = config.length * config.diameter * config.floors;

    // Utility Functions
    const calculateZoneArea = useCallback((zone) => (zone.width / SCALE) * (zone.height / SCALE), []);
    const getTotalAllocated = useCallback(() => zones.reduce((sum, z) => sum + calculateZoneArea(z), 0), [zones, calculateZoneArea]);
    
    // NHV SCALING HELPER FUNCTION
    const getScaledMinArea = useCallback((type, crewSize) => {
        const base4CArea = ZONE_TYPES[type].minArea;
        // NHV Scaling Logic (20200002973.pdf):
        // Private/Personal Zones scale linearly (crewSize / 4)
        if (ZONE_TYPES[type].category === 'private') {
            return base4CArea * (crewSize / 4);
        } else {
            // Group/Shared/Storage Zones scale sub-linearly (shared resources)
            return base4CArea * Math.pow((crewSize / 4), 0.7); 
        }
    }, []);

    // STEP 1 CONSTRAINT CHECK (20190000847.pdf)
    const checkRigidConstraints = useCallback((currentConfig) => {
        let warnings = [];
        if (currentConfig.habitatType === 'metallic' || currentConfig.habitatType === 'surface') {
            // Diameter limit for rigid structures based on standard launch fairing (e.g., 4.5m)
            if (currentConfig.diameter > 4.5) {
                warnings.push("Diameter (4.5m max): Rigid structures exceed standard launch fairing limits.");
            }
            // Length limit for rigid structures
            if (currentConfig.length > 15) {
                warnings.push("Length (15m max): Rigid structures exceed typical single-launch structural limits.");
            }
        }
        return warnings;
    }, []);

    // Logic Functions
    const addZone = (type) => {
        const minAreaScaled = getScaledMinArea(type, config.crewSize);
        setZones([...zones, {
            id: Date.now(),
            type,
            x: 50 + Math.random() * 50,
            y: 50 + Math.random() * 50,
            width: Math.sqrt(minAreaScaled) * SCALE,
            height: Math.sqrt(minAreaScaled) * SCALE,
            floor: floor,
        }]);
    };

    const updateZone = (id, updates) => {
        setZones(zones.map(z => z.id === id ? { ...z, ...updates } : z));
    };

    const deleteZone = (id) => {
        setZones(zones.filter(z => z.id !== id));
        if (selectedZone === id) setSelectedZone(null);
    };
    
    // UPDATED: Uses the scientific scaling helper
    const getZoneStatus = useCallback((zone, crewSize) => {
        const area = calculateZoneArea(zone);
        const minArea = getScaledMinArea(zone.type, crewSize); 
        if (area >= minArea) return 'ok';
        if (area >= minArea * 0.8) return 'warning';
        return 'error';
    }, [calculateZoneArea, getScaledMinArea]);
    
    const getConstraintsSummary = useCallback((currentZones = zones, currentConfig = config) => {
        // 1. Sum of all scaled minimum areas (Total REQUIRED area)
        const required = Object.keys(ZONE_TYPES).reduce((sum, type) => sum + getScaledMinArea(type, currentConfig.crewSize), 0); 
        
        // 2. Total Allocated Area
        const allocated = currentZones.reduce((sum, z) => sum + (z.width / SCALE) * (z.height / SCALE), 0);

        // 3. Compliance & Missing
        const missing = Object.keys(ZONE_TYPES).filter(type => !currentZones.some(z => z.type === type));
        const compliantZones = currentZones.filter(z => calculateZoneArea(z) >= getScaledMinArea(z.type, currentConfig.crewSize));
        const compliance = compliantZones.length / Math.max(currentZones.length, 1);
        
        return { required, allocated, missing, compliance };
    }, [zones, config, getScaledMinArea, calculateZoneArea]);

    const getZoningWarnings = useCallback((currentZone) => {
        let warnings = [];
        const checkZones = zones.filter(z => z.id !== currentZone.id && z.floor === currentZone.floor);
        
        checkZones.forEach(otherZone => {
            const type1 = currentZone.type;
            const type2 = otherZone.type;
            
            // Calculate center-to-center distance
            const dist = Math.sqrt(
                Math.pow((currentZone.x + currentZone.width / 2) - (otherZone.x + otherZone.width / 2), 2) +
                Math.pow((currentZone.y + currentZone.height / 2) - (otherZone.y + otherZone.height / 2), 2)
            );
            const threshold = 120; // Approx 4 meters in canvas pixels

            // 1. Forbidden Check (Penalize if too close)
            const isForbidden = ZONING_RULES.forbidden.some(rule => 
                (rule[0] === type1 && rule[1] === type2) || (rule[0] === type2 && rule[1] === type1)
            );
            if (isForbidden && dist < threshold) { 
                warnings.push('PROXIMITY_BAD');
            }

            // 2. Recommended Check (Penalize if too far apart)
            const isRecommended = ZONING_RULES.recommended.some(rule => 
                (rule[0] === type1 && rule[1] === type2) || (rule[0] === type2 && rule[1] === type1)
            );
            if (isRecommended && dist > threshold * 3 && !warnings.includes('PROXIMITY_BAD')) { 
                warnings.push('PROXIMITY_GOOD_MISS');
            }
        });

        return warnings;
    }, [zones]);
    
    // UPDATED: Incorporates penalties (PDF 1) and rewards (PDF 2)
    const calculateScore = useCallback(() => {
        const summary = getConstraintsSummary();
        const coverage = Math.min((zones.length / Object.keys(ZONE_TYPES).length) * 100, 100);
        const efficiency = Math.min((summary.allocated / totalArea) * 100, 100);
        const compliance = summary.compliance * 100;
        
        // ------------------ PENALTIES (PDF 1) ------------------
        
        // Zoning Penalty (for forbidden adjacencies)
        const zoningPenalty = zones.filter(z => getZoningWarnings(z).includes('PROXIMITY_BAD')).length * 5; 

        // NHV Area Deficit Penalty (Severe penalty if total required area is missed)
        let areaDeficitPenalty = 0;
        if (summary.allocated < summary.required) {
            // Penalize based on the percentage of the required area that is missing (Max 25 points)
            areaDeficitPenalty = (1 - (summary.allocated / summary.required)) * 25; 
        }

        // ------------------ REWARDS (PDF 2) ------------------
        
        const efficiencyFactor = EFFICIENCY_FACTORS[config.habitatType];
        
        // Reward for Mass Reduction
        const massEfficiencyReward = (1 - efficiencyFactor.massRatio) * 10; // Max 5 points for surface
        
        // Reward for Launch Volume Reduction
        const packingEfficiencyReward = (1 - efficiencyFactor.packedVolumeRatio) * 15; // Max 14.25 points for inflatable
        
        // ------------------ SCORE CALCULATION ------------------
        // Slightly adjust weights to account for new rewards/penalties
        const rawScore = (coverage * 0.35 + efficiency * 0.35 + compliance * 0.3);
        
        const finalScore = rawScore 
            + massEfficiencyReward 
            + packingEfficiencyReward
            - zoningPenalty 
            - areaDeficitPenalty;

        return Math.round(Math.max(0, finalScore));
    }, [getConstraintsSummary, zones, totalArea, config.habitatType, getZoningWarnings]);


    // Drag & Drop / Resize Handlers (These remain unchanged)
    const handleMouseDown = (e, zone) => {
        if (e.target.classList.contains('resize-handle')) return;
        setSelectedZone(zone.id);
        setDraggedZone({ zone, offsetX: e.clientX - zone.x, offsetY: e.clientY - zone.y });
    };

    const handleMouseMove = (e) => {
        if (!draggedZone) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const containerWidth = config.length * SCALE;
        const containerHeight = config.diameter * SCALE;
        const x = Math.max(50, Math.min(e.clientX - rect.left - draggedZone.offsetX, 50 + containerWidth - draggedZone.zone.width));
        const y = Math.max(50, Math.min(e.clientY - rect.top - draggedZone.offsetY, 50 + containerHeight - draggedZone.zone.height));
        updateZone(draggedZone.zone.id, { x, y });
    };

    const handleMouseUp = () => setDraggedZone(null);

    useEffect(() => {
        if (draggedZone) {
            window.addEventListener('mousemove', handleMouseMove);
            window.addEventListener('mouseup', handleMouseUp);
            return () => {
                window.removeEventListener('mousemove', handleMouseMove);
                window.removeEventListener('mouseup', handleMouseUp);
            };
        }
    }, [draggedZone, config.length, config.diameter]);
    
    // Export Handlers (These remain unchanged)
    const exportJSON = () => {
        const layout = { config, zones, score: calculateScore() };
        const blob = new Blob([JSON.stringify(layout, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `habitat_layout_${config.destination}_${config.crewSize}p.json`;
        link.click();
    };

    const exportImage = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        
        html2canvas(canvas, { 
            scale: 2, 
            ignoreElements: (element) => element.classList.contains('resize-handle') || element.classList.contains('do-not-capture'),
            logging: false
        }).then(c => {
            const link = document.createElement('a');
            link.download = `habitat_layout_${config.destination}_${config.crewSize}p.png`;
            link.href = c.toDataURL();
            link.click();
        });
    };

    // Scenario Management Handlers (These remain unchanged)
    const saveLayout = () => {
        if (!layoutName) {
            alert("Please enter a name for your layout.");
            return;
        }
        setSavedLayouts({
            ...savedLayouts,
            [layoutName]: { 
                config: {...config}, 
                zones: zones.map(z => ({...z})),
                score: calculateScore()
            } 
        });
        setLayoutName('');
        alert(`Layout "${layoutName}" saved!`);
    };

    const loadLayout = (name) => {
        const layout = savedLayouts[name];
        if (layout) {
            setConfig(layout.config);
            setZones(layout.zones);
            setFloor(1); 
            alert(`Layout "${name}" loaded.`);
        }
    };

    const removeLayout = (name) => {
        const newLayouts = {...savedLayouts};
        delete newLayouts[name];
        setSavedLayouts(newLayouts);
    };
    
    const summary = getConstraintsSummary();
    const score = calculateScore();
    const rigidWarnings = checkRigidConstraints(config);


    // Step 1: Mission Configuration
    if (step === 1) {
        return (
            <div className="min-h-screen bg-slate-900 text-white p-8">
                <div className="max-w-4xl mx-auto">
                    <div className="flex justify-center mb-6">
            <img 
                src={Logo} 
                alt="HabitaNova Logo" 
                className="h-24 w-auto"
            />
        </div>
                  <div>
                    
                  </div>
                    <h1 className="text-4xl font-bold mb-6">NASA Space Habitat Designer</h1>

                    <div className="bg-slate-800/50 p-6 rounded-2xl border border-blue-500/30 space-y-6">
                        {/* Destination */}
                        <div>
                            <h2 className="font-bold mb-2">Destination</h2>
                            <div className="grid grid-cols-3 gap-4">
                                {DESTINATIONS.map(dest => (
                                    <button
                                        key={dest.id}
                                        onClick={() => setConfig({ ...config, destination: dest.id })}
                                        className={`p-4 rounded-xl border-2 transition-all ${
                                            config.destination === dest.id ? 'border-blue-500 bg-blue-500/20' : 'border-slate-600 hover:border-blue-400'
                                        }`}
                                    >
                                        <div className="text-3xl">{dest.icon}</div>
                                        <div>{dest.name}</div>
                                        <div className="text-xs text-slate-400">{dest.duration}</div>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Crew Size */}
                        <div>
                            <label className="block mb-1">Crew Size: {config.crewSize} <Users size={16} className="inline-block"/></label>
                            <input
                                type="range"
                                min="1"
                                max="12"
                                value={config.crewSize}
                                onChange={e => setConfig({ ...config, crewSize: parseInt(e.target.value) })}
                                className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer range-lg"
                            />
                        </div>

                        {/* Duration */}
                        <div>
                            <label className="block mb-1">Mission Duration: {config.duration} days <Calendar size={16} className="inline-block"/></label>
                            <input
                                type="range"
                                min="7"
                                max="700"
                                value={config.duration}
                                onChange={e => setConfig({ ...config, duration: parseInt(e.target.value) })}
                                className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer range-lg"
                            />
                        </div>

                        {/* Habitat Type */}
                        <div>
                            <h2 className="font-bold mb-2">Habitat Type</h2>
                            <div className="space-y-2">
                                {HABITAT_TYPES.map(type => (
                                    <button
                                        key={type.id}
                                        onClick={() => setConfig({ ...config, habitatType: type.id })}
                                        className={`w-full p-4 rounded-xl border-2 text-left transition-all ${
                                            config.habitatType === type.id ? 'border-blue-500 bg-blue-500/20' : 'border-slate-600 hover:border-blue-400'
                                        }`}
                                    >
                                        <div className="font-bold">{type.name}</div>
                                        <div className="text-sm text-slate-400">{type.desc}</div>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Dimensions */}
                        <div className="grid grid-cols-3 gap-4">
                            <div>
                                <label>Length (m)</label>
                                <input
                                    type="number"
                                    min="5"
                                    max="50"
                                    value={config.length}
                                    onChange={e => setConfig({ ...config, length: parseFloat(e.target.value) })}
                                    className="w-full bg-slate-700 rounded px-3 py-2"
                                />
                            </div>
                            <div>
                                <label>Diameter (m)</label>
                                <input
                                    type="number"
                                    min="3"
                                    max="20"
                                    value={config.diameter}
                                    onChange={e => setConfig({ ...config, diameter: parseFloat(e.target.value) })}
                                    className="w-full bg-slate-700 rounded px-3 py-2"
                                />
                            </div>
                            <div>
                                <label>Floors</label>
                                <input
                                    type="number"
                                    min="1"
                                    max="3"
                                    value={config.floors}
                                    onChange={e => setConfig({ ...config, floors: parseInt(e.target.value) })}
                                    className="w-full bg-slate-700 rounded px-3 py-2"
                                />
                            </div>
                        </div>
                        
                        {/* LAUNCH CONSTRAINTS WARNING (PDF 2) */}
                        {rigidWarnings.length > 0 && (
                            <div className="mt-4 p-3 bg-red-800/50 rounded-lg">
                                <h3 className="font-bold text-red-400 flex items-center gap-2"><AlertCircle size={18}/> Launch Constraints VIOLATED:</h3>
                                <ul className="list-disc ml-4 text-sm mt-1">
                                    {rigidWarnings.map((w, i) => <li key={i}>{w}</li>)}
                                </ul>
                            </div>
                        )}

                        <div className="text-sm mt-2 p-3 bg-slate-700 rounded-lg">
                            <div>Total Volume: {totalVolume.toFixed(1)} m³</div>
                            <div>Total Floor Area: {totalArea.toFixed(1)} m²</div>
                            <div className="mt-1 font-bold text-blue-400">Required Minimum Area: {summary.required.toFixed(1)} m² (NHV)</div>
                            <div>Volume per Crew: {(totalVolume / config.crewSize).toFixed(1)} m³</div>
                        </div>

                        <button
                            onClick={() => setStep(2)}
                            disabled={rigidWarnings.length > 0} 
                            className="w-full mt-6 py-3 bg-blue-600 rounded-xl font-bold hover:bg-blue-700 flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                            Continue to Layout Design <Home size={20}/>
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // Step 2: Layout Design
    return (
        <div className="h-screen flex overflow-hidden bg-slate-900 text-white">
            {/* Left Panel */}
              {/* Logo */}
      
            <div className="w-80 bg-slate-800 p-4 overflow-y-auto border-r border-slate-700">
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2">Functional Zones <Layers size={18}/></h3>
                {Object.entries(ZONE_TYPES).map(([type, info]) => {
                    const total = zones.filter(z => z.type === type && z.floor === floor)
                        .reduce((sum, z) => sum + calculateZoneArea(z), 0);
                    const minRequired = getScaledMinArea(type, config.crewSize); 
                    const status = total >= minRequired ? 'ok' : total > 0 ? 'warning' : 'error';
                    return (
                        <div key={type} className="bg-slate-700/50 rounded-lg p-2 mb-2">
                            <div className="flex justify-between items-center">
                                <div className="flex items-center gap-2"><span>{info.icon}</span> {info.name}</div>
                                {status === 'ok' && <CheckCircle size={16} className="text-green-400"/>}
                                {status === 'warning' && <AlertCircle size={16} className="text-yellow-400"/>}
                                {status === 'error' && <AlertCircle size={16} className="text-red-400"/>}
                            </div>
                            <div className="text-xs text-slate-300">{total.toFixed(1)} / {minRequired.toFixed(1)} m²</div>
                            <button onClick={() => addZone(type)} className="w-full mt-1 py-1 bg-blue-600 rounded hover:bg-blue-700 text-sm">Add Zone</button>
                        </div>
                    );
                })}

                {/* Floor selector */}
                <div className="mt-4 border-t border-slate-700 pt-4">
                    <label className="font-bold mb-1 block">Floor: {floor} of {config.floors}</label>
                    <input type="range" min="1" max={config.floors} value={floor} onChange={e => setFloor(parseInt(e.target.value))} className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer range-sm"/>
                </div>

                {/* Scenario Management */}
                <div className="mt-4 border-t border-slate-700 pt-4">
                    <h3 className="font-bold mb-2">Scenario Management</h3>
                    <div className="flex gap-2 mb-2">
                        <input 
                            type="text" 
                            placeholder="Layout Name" 
                            value={layoutName} 
                            onChange={e => setLayoutName(e.target.value)} 
                            className="flex-1 bg-slate-700 rounded px-2 py-1 text-sm"
                        />
                        <button onClick={saveLayout} className="py-1 px-3 bg-green-600 rounded hover:bg-green-700 flex items-center gap-1 text-sm"><Save size={14}/> Save</button>
                    </div>
                    
                    <select 
                        onChange={(e) => loadLayout(e.target.value)} 
                        className="w-full bg-slate-700 rounded px-2 py-1 text-sm mb-2"
                        value=""
                    >
                        <option value="" disabled>Load Saved Layout...</option>
                        {Object.keys(savedLayouts).map(name => (
                            <option key={name} value={name}>{name} ({savedLayouts[name].score}%)</option>
                        ))}
                    </select>
                    
                    <button onClick={() => setShowComparison(true)} disabled={Object.keys(savedLayouts).length === 0} className="w-full py-2 bg-purple-600 rounded hover:bg-purple-700 flex items-center justify-center gap-2 text-sm disabled:opacity-50">
                        <GitCompare size={16}/> Compare Scenarios
                    </button>
                </div>

                {/* Export Buttons */}
                <div className="mt-4 border-t border-slate-700 pt-4 flex flex-col gap-2">
                    <button onClick={exportImage} className="w-full py-2 bg-indigo-600 rounded hover:bg-indigo-700 flex items-center justify-center gap-2">
                        <Download size={16}/> Export Layout Image
                    </button>
                    <button onClick={exportJSON} className="w-full py-2 bg-indigo-700 rounded hover:bg-indigo-800 flex items-center justify-center gap-2">
                        <Download size={16}/> Export Layout JSON
                    </button>
                </div>

                <button onClick={() => setStep(1)} className="w-full mt-4 py-2 bg-slate-700 rounded hover:bg-slate-600">
                    ← Change Mission Config
                </button>
            </div>

            {/* Canvas */}
            <div ref={canvasRef} className="flex-1 relative bg-slate-950 overflow-hidden">
                {/* Habitat Outline */}
                <div className="absolute border-4 border-blue-500/30 rounded-lg"
                    style={{
                        left: 50,
                        top: 50,
                        width: config.length * SCALE,
                        height: config.diameter * SCALE
                    }}
                />
                <div className="absolute top-2 left-1/2 -translate-x-1/2 text-sm text-slate-400">Length: {config.length}m</div>
                <div className="absolute top-1/2 -translate-y-1/2 left-0 rotate-90 origin-top-left ml-14 text-sm text-slate-400">Diameter/Width: {config.diameter}m</div>
                <div className="absolute top-1/2 left-1/2 text-2xl font-bold text-white/10 select-none do-not-capture">Floor {floor} Layout</div>
                
                {/* Zones */}
                {zones.filter(z => z.floor === floor).map(zone => {
                    const zoneType = ZONE_TYPES[zone.type];
                    const status = getZoneStatus(zone, config.crewSize);
                    const isSelected = selectedZone === zone.id;
                    const warnings = getZoningWarnings(zone);
                    
                    const isBadProximity = warnings.includes('PROXIMITY_BAD');
                    const isGoodProximityMiss = warnings.includes('PROXIMITY_GOOD_MISS');
                    
                    let borderColor = status === 'ok' ? '#10B981' : status === 'warning' ? '#F59E0B' : '#EF4444';
                    if (isBadProximity) borderColor = '#FF0000'; // Override with critical zoning failure

                    return (
                        <div key={zone.id}
                            className={`absolute rounded-lg cursor-move ${isSelected ? 'ring-4 ring-white z-10' : ''}`}
                            style={{
                                left: zone.x,
                                top: zone.y,
                                width: zone.width,
                                height: zone.height,
                                backgroundColor: zoneType.color + (isBadProximity ? '80' : '40'),
                                border: `3px solid ${borderColor}`
                            }}
                            onMouseDown={e => handleMouseDown(e, zone)}
                        >
                            <div className="p-1 text-xs font-bold flex flex-col justify-between h-full">
                                <div className="flex justify-between items-center">
                                    <span>{zoneType.icon} {zoneType.name}</span>
                                    <button onClick={(e) => { e.stopPropagation(); deleteZone(zone.id); }} className="bg-red-500 px-1 rounded hover:bg-red-600">×</button>
                                </div>
                                <div>
                                    <div className="text-slate-300">{calculateZoneArea(zone).toFixed(1)} m²</div>
                                    {isBadProximity && <div className="text-red-400 text-[10px] font-normal">⚠️ **Critical Zoning Conflict**</div>}
                                    {isGoodProximityMiss && <div className="text-yellow-400 text-[10px] font-normal">🟡 Recommended adjacency missed</div>}
                                </div>
                            </div>

                            {/* Resize handle */}
                            <div className="resize-handle absolute bottom-0 right-0 w-4 h-4 bg-white rounded-tl cursor-se-resize"
                                onMouseDown={e => {
                                    e.stopPropagation();
                                    const startX = e.clientX, startY = e.clientY;
                                    const startWidth = zone.width, startHeight = zone.height;
                                    const handleResize = (e) => {
                                        const newWidth = Math.max(50, startWidth + e.clientX - startX);
                                        const newHeight = Math.max(50, startHeight + e.clientY - startY);
                                        const containerWidth = config.length * SCALE;
                                        const containerHeight = config.diameter * SCALE;
                                        const finalWidth = Math.min(newWidth, 50 + containerWidth - zone.x);
                                        const finalHeight = Math.min(newHeight, 50 + containerHeight - zone.y);
                                        updateZone(zone.id, { width: finalWidth, height: finalHeight });
                                    };
                                    const stopResize = () => { window.removeEventListener('mousemove', handleResize); window.removeEventListener('mouseup', stopResize); };
                                    window.addEventListener('mousemove', handleResize);
                                    window.addEventListener('mouseup', stopResize);
                                }}
                            />
                        </div>
                    );
                })}
            </div>

            {/* Right Panel */}
            <div className="w-80 bg-slate-800 p-4 overflow-y-auto border-l border-slate-700">
                <h3 className="text-lg font-bold mb-4">Mission Status</h3>
                <div className="bg-gradient-to-br from-blue-600 to-purple-600 p-4 rounded-xl text-center mb-4">
                    <div className="text-4xl font-bold">{score}%</div>
                    <div className="text-sm opacity-90">Mission Success Score</div>
                </div>

                <div className="bg-slate-700/50 p-3 rounded-lg mb-2">
                    <div className="text-sm text-slate-400 mb-1">Total Allocated Area (Habitat)</div>
                    <div className="text-xl font-bold">{summary.allocated.toFixed(1)} / {totalArea.toFixed(0)} m²</div>
                </div>
                
                {/* NEW NHV AREA DEFICIT WARNING */}
                <div className="bg-slate-700/50 p-3 rounded-lg mb-2">
                    <div className="text-sm text-slate-400 mb-1">Total NHV Required</div>
                    {summary.allocated < summary.required ? (
                        <div className="text-red-400 text-xl font-bold flex items-center gap-1">
                            <AlertCircle size={18}/> {summary.allocated.toFixed(1)} / {summary.required.toFixed(1)} m²
                        </div>
                    ) : (
                        <div className="text-green-400 text-xl font-bold flex items-center gap-1">
                            <CheckCircle size={18}/> {summary.allocated.toFixed(1)} / {summary.required.toFixed(1)} m²
                        </div>
                    )}
                    <div className="text-xs text-slate-400 mt-1">Total area allocated must meet the sum of minimum zone requirements (NHV).</div>
                </div>

                <div className="bg-slate-700/50 p-3 rounded-lg mb-2">
                    <div className="text-sm text-slate-400 mb-1">Area Compliance (Scaled Min Area)</div>
                    <div className="text-xl font-bold">{zones.filter(z => getZoneStatus(z, config.crewSize) === 'ok').length} / {zones.length} Zones OK</div>
                    <div className="text-xs text-yellow-400">{zones.filter(z => getZoneStatus(z, config.crewSize) === 'warning').length} Warning, {zones.filter(z => getZoneStatus(z, config.crewSize) === 'error').length} Error</div>
                </div>
                
                <div className="bg-slate-700/50 p-3 rounded-lg mb-2">
                    <div className="text-sm text-slate-400 mb-1">Zoning Issues</div>
                    {zones.filter(z => getZoningWarnings(z).length > 0).length > 0 ? (
                        <div className="max-h-24 overflow-y-auto">
                            {zones.filter(z => getZoningWarnings(z).includes('PROXIMITY_BAD')).map(z => 
                                <div key={z.id} className="text-red-400 text-xs flex items-center gap-1"><AlertCircle size={12}/>{ZONE_TYPES[z.type].name} **Bad Proximity**</div>)}
                            {zones.filter(z => getZoningWarnings(z).includes('PROXIMITY_GOOD_MISS')).map(z => 
                                <div key={z.id} className="text-yellow-400 text-xs flex items-center gap-1"><AlertCircle size={12}/>{ZONE_TYPES[z.type].name} **Rec. Proximity Miss**</div>)}
                        </div>
                    ) : <div className="text-green-400 text-xs flex items-center gap-1"><CheckCircle size={12}/>Zoning OK</div>}
                </div>

                <div className="bg-slate-700/50 p-3 rounded-lg mb-2">
                    <div className="text-sm text-slate-400 mb-1">Missing Required Zones</div>
                    {summary.missing.length > 0 ? (
                        <div className="max-h-24 overflow-y-auto">
                            {summary.missing.map(t => <div key={t} className="text-red-400 text-xs flex items-center gap-1"><AlertCircle size={12}/>{ZONE_TYPES[t].name}</div>)}
                        </div>
                    ) : <div className="text-green-400 text-xs flex items-center gap-1"><CheckCircle size={12}/>All zones present</div>}
                </div>
            </div>
            
            {/* Comparison Modal (NEW) */}
            {showComparison && <ComparisonModal 
                savedLayouts={savedLayouts} 
                onClose={() => setShowComparison(false)}
                removeLayout={removeLayout}
                getConstraintsSummary={getConstraintsSummary}
                getScore={calculateScore}
                currentConfig={config}
            />}
        </div>
    );
}

// NEW: Comparison Modal Component (Placeholder for completeness)
const ComparisonModal = ({ savedLayouts, onClose, removeLayout, getConstraintsSummary, getScore, currentConfig }) => {
    
    // For a simple hackathon demo, we'll only show saved layouts.
    const layouts = Object.entries(savedLayouts).map(([name, data]) => ({ name, ...data }));

    if (layouts.length === 0) return null;

    return (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
            <div className="bg-slate-800 p-6 rounded-xl w-4/5 max-w-4xl max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-center mb-4 border-b border-slate-700 pb-2">
                    <h2 className="text-2xl font-bold text-blue-400">Layout Comparison Analysis</h2>
                    <button onClick={onClose} className="p-2 bg-slate-700 rounded-full hover:bg-slate-600"><X size={20} /></button>
                </div>
                
                <p className="text-sm text-slate-300 mb-4">Compare key performance indicators across your saved design iterations, including the **Mass & Volume Efficiency** derived from NASA's softgoods research.</p>

                <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-700">
                        <thead>
                            <tr>
                                <th className="px-3 py-2 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Layout</th>
                                <th className="px-3 py-2 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Score</th>
                                <th className="px-3 py-2 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Type / Crew</th>
                                <th className="px-3 py-2 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Required NHV</th>
                                <th className="px-3 py-2 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Mass Efficiency</th>
                                <th className="px-3 py-2 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-700">
                            {layouts.map((layout) => {
                                const summary = getConstraintsSummary(layout.zones, layout.config);
                                const totalVolume = Math.PI * Math.pow(layout.config.diameter / 2, 2) * layout.config.length;
                                const effFactor = EFFICIENCY_FACTORS[layout.config.habitatType];
                                const massSaving = (1 - effFactor.massRatio) * 100;
                                return (
                                    <tr key={layout.name} className="hover:bg-slate-700/50 transition-colors">
                                        <td className="px-3 py-2 whitespace-nowrap font-bold">{layout.name}</td>
                                        <td className="px-3 py-2 whitespace-nowrap text-lg text-green-400">{layout.score}%</td>
                                        <td className="px-3 py-2 whitespace-nowrap text-sm">{layout.config.habitatType} / {layout.config.crewSize}p</td>
                                        <td className="px-3 py-2 whitespace-nowrap text-sm text-blue-300">{summary.allocated.toFixed(1)} / {summary.required.toFixed(1)} m²</td>
                                        <td className="px-3 py-2 whitespace-nowrap text-sm text-yellow-300">-{massSaving.toFixed(0)}% Mass ({effFactor.packedVolumeRatio*100}% Launch Vol)</td>
                                        <td className="px-3 py-2 whitespace-nowrap text-right">
                                            <button onClick={() => removeLayout(layout.name)} className="text-red-500 hover:text-red-400"><Trash2 size={16}/></button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}