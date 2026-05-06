import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Square, Info, Activity, Zap, ZapOff, ShieldCheck, ShieldAlert, Waves, Music, X, Sliders, Eye, Radio, Camera, Target, Maximize, Binary, Gauge, ChevronUp, ChevronDown, ChevronsUpDown } from 'lucide-react';

const DetailedCameraIcon = ({ size = 18, className = "" }) => (
  <svg 
    width={size} 
    height={size} 
    viewBox="0 0 24 24" 
    fill="none" 
    stroke="currentColor" 
    strokeWidth="2" 
    strokeLinecap="round" 
    strokeLinejoin="round" 
    className={className}
  >
    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
    <circle cx="12" cy="13" r="3" />
    <circle cx="12" cy="13" r="1.5" strokeWidth="1" opacity="0.5" />
    <line x1="19" y1="10" x2="19.01" y2="10" strokeWidth="3" />
  </svg>
);

const App = () => {
  const [isActive, setIsActive] = useState(false);
  const [cameras, setCameras] = useState([]);
  const [selectedCamera, setSelectedCamera] = useState('');
  const [sampleSize, setSampleSize] = useState(80); 
  const [isDiscreet, setIsDiscreet] = useState(true); 
  const [isStabilized, setIsStabilized] = useState(false);
  const [isChordMode, setIsChordMode] = useState(false);
  const [arpMode, setArpMode] = useState('OFF'); // OFF, UP, UPDOWN, DOWN
  const [showInfo, setShowInfo] = useState(false);
  const [metrics, setMetrics] = useState({ brightness: 0, saturation: 0, variance: 0 });
  const [audioMetrics, setAudioMetrics] = useState({ freqPercent: 0, saw: 0, lfo: 0 });
  const [currentNote, setCurrentNote] = useState({ freq: 0, name: '', quality: '' });
  const [error, setError] = useState(null);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const audioCtxRef = useRef(null);
  const oscillatorsRef = useRef({ sine: null, sawtooth: null, lfo: null, chord1: null, chord2: null });
  const nodesRef = useRef({ gain: null, sawGain: null, filter: null, lfoGain: null, chordGain: null, sineGain: null });
  const requestRef = useRef(null);
  const lastNoteRef = useRef(0);
  
  const arpTimerRef = useRef(null);
  const arpIndexRef = useRef(0);
  const arpDirectionRef = useRef(1);

  const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  
  const getNoteName = (freq) => {
    if (!freq || freq <= 0) return "";
    const midi = Math.round(12 * Math.log2(freq / 440) + 69);
    const octave = Math.floor(midi / 12) - 1;
    const name = NOTE_NAMES[midi % 12];
    return `${name}${octave}`;
  };

  const PENTATONIC_SCALE = [
    27.50, 30.87, 32.70, 36.71, 41.20, 49.00, 55.00, 65.41, 73.42, 82.41, 98.00, 110.00, 
    130.81, 146.83, 164.81, 196.00, 220.00,
    261.63, 293.66, 329.63, 392.00, 440.00,
    523.25, 587.33, 659.25, 783.99, 880.00,
    1046.50, 1174.66, 1318.51, 1567.98, 1760.00, 2093.00, 2349.32, 2637.02, 3135.96, 3520.00,
    4186.01
  ];

  const getNearestNote = (brightness) => {
    const maxIdx = PENTATONIC_SCALE.length - 1;
    const midIdx = Math.floor(maxIdx / 2); 
    let index;
    if (brightness <= 127) {
      index = Math.round((brightness / 127) * midIdx);
    } else {
      index = midIdx + Math.round(((brightness - 127) / 128) * (maxIdx - midIdx));
    }
    return PENTATONIC_SCALE[Math.max(0, Math.min(index, maxIdx))];
  };

  const initAudio = async () => {
    try {
      if (!audioCtxRef.current) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        audioCtxRef.current = new AudioContext();
      }
      if (audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume();
      }
      const ctx = audioCtxRef.current;
      const now = ctx.currentTime;
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0, now);
      masterGain.connect(ctx.destination);
      
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 4; 
      filter.connect(masterGain);

      const sine = ctx.createOscillator();
      sine.type = 'sine';
      const sineGain = ctx.createGain();
      sineGain.gain.setValueAtTime(0.6, now);

      const sawtooth = ctx.createOscillator();
      sawtooth.type = 'sawtooth';

      const chord1 = ctx.createOscillator();
      chord1.type = 'sine';
      const chord2 = ctx.createOscillator();
      chord2.type = 'sine';
      
      const sawGain = ctx.createGain();
      sawGain.gain.setValueAtTime(0, now);

      const chordGain = ctx.createGain();
      chordGain.gain.setValueAtTime(0, now);
      
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(6, now);
      
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(0, now);

      lfo.connect(lfoGain);
      lfoGain.connect(sine.frequency);
      lfoGain.connect(sawtooth.frequency);
      lfoGain.connect(chord1.frequency);
      lfoGain.connect(chord2.frequency);

      sine.connect(sineGain);
      sineGain.connect(filter);
      
      sawtooth.connect(sawGain);
      sawGain.connect(filter);

      chord1.connect(chordGain);
      chord2.connect(chordGain);
      chordGain.connect(filter);

      sine.start();
      sawtooth.start();
      chord1.start();
      chord2.start();
      lfo.start();

      oscillatorsRef.current = { sine, sawtooth, lfo, chord1, chord2 };
      nodesRef.current = { gain: masterGain, filter, sawGain, lfoGain, chordGain, sineGain };

      masterGain.gain.setTargetAtTime(0.4, now, 0.05);
      setIsActive(true);
    } catch (err) {
      setError("Audio initialization failed.");
    }
  };

  const stopAudio = () => {
    if (nodesRef.current.gain) {
      nodesRef.current.gain.gain.setTargetAtTime(0, audioCtxRef.current.currentTime, 0.05);
    }
    setTimeout(() => {
      setIsActive(false);
      Object.values(oscillatorsRef.current).forEach(osc => {
        try { osc?.stop(); } catch(e) {}
      });
      audioCtxRef.current?.close();
      audioCtxRef.current = null;
    }, 100);
  };

  const getDevices = async () => {
    try {
      let devices = await navigator.mediaDevices.enumerateDevices();
      const needsPermission = devices.some(d => d.kind === 'videoinput' && !d.label);
      if (needsPermission) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        devices = await navigator.mediaDevices.enumerateDevices();
        stream.getTracks().forEach(track => track.stop());
      }
      const videoDevices = devices.filter(d => d.kind === 'videoinput');
      setCameras(videoDevices);
      if (videoDevices.length > 0 && !selectedCamera) {
        const back = videoDevices.find(d => 
          d.label.toLowerCase().includes('back') || 
          d.label.toLowerCase().includes('environment') || 
          d.label.toLowerCase().includes('rear')
        );
        setSelectedCamera(back ? back.deviceId : videoDevices[0].deviceId);
      }
    } catch (err) {
      setError("Camera access denied.");
    }
  };

  useEffect(() => {
    getDevices();
    navigator.mediaDevices.ondevicechange = getDevices;
    return () => { navigator.mediaDevices.ondevicechange = null; };
  }, []);

  const startVideo = useCallback(async () => {
    if (requestRef.current) cancelAnimationFrame(requestRef.current);
    try {
      const currentDevice = cameras.find(c => c.deviceId === selectedCamera);
      const isEnvironment = currentDevice?.label?.toLowerCase().includes('back') || 
                           currentDevice?.label?.toLowerCase().includes('environment') ||
                           currentDevice?.label?.toLowerCase().includes('rear');
      const constraints = {
        video: { 
          deviceId: selectedCamera ? { exact: selectedCamera } : undefined,
          facingMode: isEnvironment ? "environment" : "user",
          width: { ideal: 640 },
          height: { ideal: 480 }
        }
      };
      if (videoRef.current?.srcObject) {
        videoRef.current.srcObject.getTracks().forEach(track => track.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      setError("Camera stream error.");
    }
  }, [selectedCamera, cameras]);

  useEffect(() => {
    startVideo();
  }, [startVideo]);

  const processFrame = useCallback(() => {
    if (!videoRef.current || !canvasRef.current || !isActive) {
      requestRef.current = requestAnimationFrame(processFrame);
      return;
    }
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (video.readyState < 2) { 
      requestRef.current = requestAnimationFrame(processFrame);
      return;
    }
    const size = sampleSize;
    const x = (canvas.width - size) / 2;
    const y = (canvas.height - size) / 2;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const imageData = ctx.getImageData(x, y, size, size);
    const data = imageData.data;
    
    let totalLum = 0;
    let totalSat = 0;
    let lumValues = [];
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i+1], b = data[i+2];
      const l = (0.2126 * r + 0.7152 * g + 0.0722 * b);
      totalLum += l;
      lumValues.push(l);
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      totalSat += (max - min);
    }
    
    const avgLum = totalLum / (size * size);
    const avgSat = totalSat / (size * size);
    const mean = avgLum;
    const variance = Math.sqrt(
      lumValues.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / lumValues.length
    );

    setMetrics({
      brightness: Math.round(avgLum),
      saturation: Math.round((avgSat / 255) * 100),
      variance: Math.round(variance)
    });

    if (audioCtxRef.current && isActive) {
      const audioCtx = audioCtxRef.current;
      const targetFreq = getNearestNote(avgLum);
      const now = audioCtx.currentTime;
      const ramp = isDiscreet ? 0 : 0.03;

      const shouldUpdate = !isStabilized || Math.abs(targetFreq - lastNoteRef.current) > 10;
      
      if (shouldUpdate) {
        const isMajor = avgLum > 128;
        const thirdInterval = isMajor ? 1.2599 : 1.1892;
        const fifthInterval = 1.4983;
        const f1 = targetFreq;
        const f2 = targetFreq * thirdInterval;
        const f3 = targetFreq * fifthInterval;

        if (arpMode === 'OFF') {
          if (isDiscreet) {
            oscillatorsRef.current.sine.frequency.setValueAtTime(f1, now);
            oscillatorsRef.current.sawtooth.frequency.setValueAtTime(f1, now);
            oscillatorsRef.current.chord1.frequency.setValueAtTime(f2, now);
            oscillatorsRef.current.chord2.frequency.setValueAtTime(f3, now);
          } else {
            oscillatorsRef.current.sine.frequency.setTargetAtTime(f1, now, ramp);
            oscillatorsRef.current.sawtooth.frequency.setTargetAtTime(f1, now, ramp);
            oscillatorsRef.current.chord1.frequency.setTargetAtTime(f2, now, ramp);
            oscillatorsRef.current.chord2.frequency.setTargetAtTime(f3, now, ramp);
          }
        } else {
          const freqs = [f1, f2, f3];
          const activeFreq = freqs[arpIndexRef.current];
          if (isDiscreet) {
            oscillatorsRef.current.sine.frequency.setValueAtTime(activeFreq, now);
            oscillatorsRef.current.sawtooth.frequency.setValueAtTime(activeFreq, now);
          } else {
            oscillatorsRef.current.sine.frequency.setTargetAtTime(activeFreq, now, ramp);
            oscillatorsRef.current.sawtooth.frequency.setTargetAtTime(activeFreq, now, ramp);
          }
        }
        
        setCurrentNote({ 
          freq: Math.round(targetFreq),
          name: getNoteName(targetFreq),
          quality: isMajor ? 'MAJ' : 'MIN'
        });
        lastNoteRef.current = targetFreq;
      }
      
      const rawSat = (avgSat / 255);
      const aggressiveSat = Math.sqrt(rawSat); 
      const sawVol = aggressiveSat * 0.6; 
      nodesRef.current.sawGain.gain.setTargetAtTime(sawVol, now, ramp);

      if (arpMode === 'OFF') {
        const rootVolume = isChordMode ? 0.5 : 0.8;
        const chordVol = isChordMode ? 0.45 : 0;
        nodesRef.current.sineGain.gain.setTargetAtTime(rootVolume, now, 0.1);
        nodesRef.current.chordGain.gain.setTargetAtTime(chordVol, now, 0.1);
      }
      
      const lfoDepth = (variance / 40) * 20; 
      nodesRef.current.lfoGain.gain.setTargetAtTime(lfoDepth, now, ramp);
      
      const cutoff = 200 + (avgLum / 255) * 8000;
      nodesRef.current.filter.frequency.setTargetAtTime(cutoff, now, ramp);

      setAudioMetrics({
        freqPercent: Math.round((avgLum / 255) * 100), 
        saw: Math.round(aggressiveSat * 100),
        lfo: Math.round(Math.min((lfoDepth / 20) * 100, 100))
      });
    }
    requestRef.current = requestAnimationFrame(processFrame);
  }, [isActive, sampleSize, isDiscreet, isStabilized, isChordMode, arpMode]);

  useEffect(() => {
    requestRef.current = requestAnimationFrame(processFrame);
    return () => cancelAnimationFrame(requestRef.current);
  }, [processFrame]);

  useEffect(() => {
    if (isActive && arpMode !== 'OFF') {
      const step = () => {
        const now = audioCtxRef.current.currentTime;
        const duration = 0.2; 
        
        nodesRef.current.sineGain.gain.cancelScheduledValues(now);
        nodesRef.current.sineGain.gain.setValueAtTime(0, now);
        nodesRef.current.sineGain.gain.linearRampToValueAtTime(0.8, now + 0.01);
        nodesRef.current.sineGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

        if (arpMode === 'UP') {
          arpIndexRef.current = (arpIndexRef.current + 1) % 3;
        } else if (arpMode === 'DOWN') {
          arpIndexRef.current = (arpIndexRef.current - 1 + 3) % 3;
        } else if (arpMode === 'UPDOWN') {
          arpIndexRef.current += arpDirectionRef.current;
          if (arpIndexRef.current >= 2) {
            arpIndexRef.current = 2;
            arpDirectionRef.current = -1;
          } else if (arpIndexRef.current <= 0) {
            arpIndexRef.current = 0;
            arpDirectionRef.current = 1;
          }
        }
      };
      
      nodesRef.current.chordGain.gain.setValueAtTime(0, audioCtxRef.current.currentTime);
      arpTimerRef.current = setInterval(step, 200);
    } else {
      clearInterval(arpTimerRef.current);
      arpIndexRef.current = 0;
      arpDirectionRef.current = 1;
    }
    return () => clearInterval(arpTimerRef.current);
  }, [isActive, arpMode]);

  const cycleArpMode = () => {
    const modes = ['OFF', 'UP', 'UPDOWN', 'DOWN'];
    const currentIdx = modes.indexOf(arpMode);
    setArpMode(modes[(currentIdx + 1) % modes.length]);
  };

  return (
    <div className="min-h-screen bg-black text-white flex flex-col font-sans select-none overflow-hidden">
      <style>{`
        .yellow-slider::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          width: 28px;
          height: 18px;
          background: transparent;
          border-radius: 4px;
          cursor: pointer;
          border: 2px solid #facc15;
          box-shadow: 0 0 10px rgba(250, 204, 21, 0.4);
          transition: transform 0.1s ease, box-shadow 0.1s ease, background 0.2s ease;
        }
        .yellow-slider::-webkit-slider-thumb:active { 
          transform: scale(1.1); 
          background: rgba(250, 204, 21, 0.1);
          box-shadow: 0 0 18px rgba(250, 204, 21, 0.7); 
        }
        .yellow-slider::-moz-range-thumb {
          width: 28px; 
          height: 18px; 
          background: transparent; 
          border-radius: 4px;
          cursor: pointer; 
          border: 2px solid #facc15; 
          box-shadow: 0 0 10px rgba(250, 204, 21, 0.4);
        }
        @keyframes subtle-glow {
          0%, 100% { filter: drop-shadow(0 0 4px rgba(217, 70, 239, 0.6)); }
          50% { filter: drop-shadow(0 0 8px rgba(217, 70, 239, 0.9)); }
        }
        @keyframes red-live-pulse {
          0%, 100% { 
            box-shadow: 0 0 6px rgba(239, 68, 68, 0.1), inset 0 0 3px rgba(239, 68, 68, 0.05); 
            border-color: rgba(239, 68, 68, 0.2);
          }
          50% { 
            box-shadow: 0 0 14px rgba(239, 68, 68, 0.3), inset 0 0 8px rgba(239, 68, 68, 0.1); 
            border-color: rgba(239, 68, 68, 0.4);
          }
        }
        .synth-title {
          background: linear-gradient(to bottom right, #e879f9, #d946ef, #6366f1);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
        }
        .info-icon-gradient {
          color: #d946ef;
          filter: drop-shadow(0 0 2px rgba(217, 70, 239, 0.3));
        }
        .frame-idle-border {
          border: 2.5px solid transparent;
          background-image: linear-gradient(#171717, #171717), linear-gradient(to bottom right, rgba(232, 121, 249, 0.3), rgba(217, 70, 239, 0.3), rgba(99, 102, 241, 0.3));
          background-origin: border-box;
          background-clip: padding-box, border-box;
        }
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>

      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 space-y-0.5 overflow-y-auto relative">
        {/* Modal Information Panel */}
        {showInfo && (
          <div className="absolute inset-0 z-[110] flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl animate-in fade-in zoom-in duration-300" onClick={() => setShowInfo(false)}>
            <div className="w-full max-w-xl bg-neutral-900 border border-white/10 rounded-[1.5rem] p-4 relative shadow-2xl overflow-y-auto max-h-[90vh] no-scrollbar" onClick={(e) => e.stopPropagation()}>
              <button 
                onClick={() => setShowInfo(false)} 
                className="absolute top-3 right-3 p-2 rounded-full hover:bg-white/10 text-white/40 hover:text-white transition-colors z-[120]"
              >
                <X size={20} />
              </button>
              
              <div className="space-y-4 pb-2">
                <div className="flex flex-col gap-0.5">
                  <p className="text-2xl font-black italic tracking-tighter synth-title uppercase">CAMSYNTH</p>
                  <p className="text-[11px] text-fuchsia-400 font-mono font-bold tracking-[0.4em] uppercase border-l-2 border-fuchsia-500/80 pl-2">Light to sound Synth</p>
                </div>
                
                {/* 01: Input Hardware & Output */}
                <section className="space-y-2">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5 flex flex-col">
                      <div className="flex items-center gap-2 border-b border-blue-500/30 pb-1">
                        <Camera size={12} className="text-blue-400" />
                        <h3 className="text-[11px] font-black text-blue-400 tracking-[0.2em] uppercase">Input</h3>
                      </div>
                      <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 flex-1 flex items-start gap-2">
                        <div className="p-1.5 rounded-lg bg-blue-500/20 text-blue-400 shrink-0">
                          <Camera size={14} />
                        </div>
                        <div>
                          <p className="text-[11px] font-black text-blue-400 mb-0.5 uppercase tracking-wider">Camera</p>
                          <p className="text-[13px] text-blue-400/60 leading-snug font-medium">Select the camera feed to sample from available sensors.</p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5 flex flex-col">
                      <div className="flex items-center gap-2 border-b border-emerald-500/30 pb-1">
                        <Play size={12} className="text-emerald-400" />
                        <h3 className="text-[11px] font-black text-emerald-400 tracking-[0.2em] uppercase">Output</h3>
                      </div>
                      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex-1 flex items-start gap-2">
                        <div className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 shrink-0">
                          <Play size={14} />
                        </div>
                        <div>
                          <p className="text-[11px] font-black text-emerald-400 mb-0.5 uppercase tracking-wider">Synthesise</p>
                          <p className="text-[13px] text-emerald-400/60 leading-snug font-medium">Press the play button to start and stop synthesis.</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                {/* 02: Sampling & Synthesis */}
                <section className="space-y-2">
                  <div className="flex items-center gap-2 border-b border-yellow-500/30 pb-1">
                    <Target size={12} className="text-yellow-400" />
                    <h3 className="text-[11px] font-black text-yellow-400 tracking-[0.2em] uppercase">Sampling and Synthesis</h3>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    <div className="p-3 rounded-xl bg-yellow-500/10 border border-yellow-500/20 flex items-start gap-3">
                      <div className="p-1.5 rounded-lg bg-yellow-500/20 text-yellow-400 shrink-0">
                        <Maximize size={14} />
                      </div>
                      <div>
                        <p className="text-[11px] font-black text-yellow-400 mb-0.5 uppercase tracking-wider">Sampling</p>
                        <p className="text-[13px] text-yellow-400/60 leading-snug font-medium">The reticle shows the area of the camera feed being sampled, which can be resized using the slider. The resulting note is shown in the top right of the camera feed.</p>
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-yellow-500/10 border border-yellow-500/20 flex items-start gap-3">
                      <div className="p-1.5 rounded-lg bg-yellow-500/20 text-yellow-400 shrink-0">
                        <Binary size={14} />
                      </div>
                      <div>
                        <p className="text-[11px] font-black text-yellow-400 mb-0.5 uppercase tracking-wider">Synthesis</p>
                        <p className="text-[13px] text-yellow-400/60 leading-snug font-medium">The readouts across the bottom of the camera feed show synthesis properties. Luminosity controls frequency, saturation controls intensity, and variations control LFO strength.</p>
                      </div>
                    </div>
                  </div>
                </section>

                {/* 03: Performance */}
                <section className="space-y-2">
                  <div className="flex items-center gap-2 border-b border-purple-500/30 pb-1">
                    <Activity size={12} className="text-purple-400" />
                    <h3 className="text-[11px] font-black text-purple-400 tracking-[0.2em] uppercase">Performance</h3>
                  </div>
                  <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-start gap-3">
                     <div className="p-1.5 rounded-lg bg-purple-500/20 text-purple-400 shrink-0">
                      <Sliders size={14} />
                    </div>
                    <p className="text-[13px] text-purple-400/60 leading-snug font-medium">Arpeggiator, Chord and Glissando control note performance. Chords are performed as major or minor based on image intensity. Stabilisation filters sensor noise in low light.</p>
                  </div>
                </section>
              </div>
            </div>
          </div>
        )}

        {/* Header Bar */}
        <div className="w-full max-w-2xl flex justify-between items-center px-4 pb-4">
          <h1 
            className="text-2xl font-black italic tracking-tighter synth-title"
            style={{ animation: 'subtle-glow 3s infinite ease-in-out' }}
          >
            CAMSYNTH
          </h1>
          <button 
            onClick={() => setShowInfo(true)}
            className="p-2 rounded-full hover:bg-white/10 transition-all active:scale-90 group"
          >
            <Info size={24} className="info-icon-gradient opacity-60 group-hover:opacity-100" />
          </button>
        </div>

        {/* Viewport Container */}
        <div 
          className={`w-full max-w-2xl aspect-square md:aspect-video relative rounded-[2.5rem] overflow-hidden shrink-0 transition-all duration-700 ${!isActive ? 'frame-idle-border' : 'border-[2.5px] border-red-500/20 bg-neutral-900'}`}
          style={{ 
            animation: isActive ? 'red-live-pulse 2.5s infinite ease-in-out' : 'none',
          }}
        >
          <video ref={videoRef} autoPlay playsInline muted
            className={`w-full h-full object-cover transition-all duration-700 ${isActive ? 'opacity-60 scale-105 blur-[1px]' : 'opacity-20'}`}
          />
          <canvas ref={canvasRef} className="hidden" width="640" height="480" />

          {/* OVERLAY: Note Display */}
          <div className="absolute top-0 inset-x-0 p-8 flex justify-end items-start pointer-events-none z-20">
            {isActive && (
              <div className="flex flex-col items-end gap-0.5 h-[38px] justify-center">
                <div className="flex items-baseline">
                   <span className="text-[20px] font-mono font-bold text-yellow-400 drop-shadow-[0_0_12px_rgba(250,204,21,0.6)] tracking-tight uppercase leading-none">
                    {currentNote.name}
                  </span>
                  <span className="text-[14px] font-mono font-black text-yellow-400 drop-shadow-[0_0_8px_rgba(250,204,21,0.4)] tracking-[0.05em] uppercase ml-2 translate-y-[-0.5px] leading-none opacity-80">
                    {isChordMode || arpMode !== 'OFF' ? currentNote.quality : ''}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Rectifier / Reticle */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
             <div className={`border rounded-xl transition-all duration-150 flex items-center justify-center ${isActive ? 'border-yellow-400/60 shadow-[0_0_20px_rgba(250,204,21,0.3)]' : 'border-white/20'}`}
                  style={{ width: `${sampleSize}px`, height: `${sampleSize}px` }}>
                <div className={`w-3 h-3 rounded-full transition-all duration-300 ${isActive ? 'bg-yellow-400 scale-110 shadow-[0_0_15px_rgba(250,204,21,0.8)]' : 'bg-white/20 scale-100'}`} />
             </div>
          </div>

          {/* Metrics HUD */}
          <div className="absolute inset-0 p-8 pointer-events-none flex flex-col justify-end">
            <div className="flex flex-col gap-6 z-10">
              <div className="grid grid-cols-3 gap-6">
                {[
                  { label: 'LUM', val: metrics.brightness, max: 255, color: 'bg-blue-400', textColor: 'text-blue-400' },
                  { label: 'SAT', val: metrics.saturation, max: 100, color: 'bg-emerald-400', textColor: 'text-emerald-400' },
                  { label: 'VAR', val: metrics.variance, max: 60, color: 'bg-red-400', textColor: 'text-red-400' }
                ].map(m => (
                  <div key={m.label} className="flex flex-col gap-1.5 px-1">
                      <div className="flex justify-between items-baseline">
                        <span className={`text-[10px] font-black tracking-widest ${isActive ? m.textColor : 'text-white/20'}`}>{m.label}</span>
                        <span className={`text-[13px] font-mono font-bold ${isActive ? m.textColor : 'text-white/20'}`}>{isActive ? m.val : '--'}</span>
                      </div>
                      <div className="h-0.5 bg-white/5 rounded-full overflow-hidden">
                        <div className={`h-full ${m.color} transition-all duration-75 ${isActive ? 'opacity-60' : 'opacity-0'}`}
                              style={{ width: `${(m.val/m.max)*100}%` }} />
                      </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-6">
                {[
                  { label: 'FRQ', val: audioMetrics.freqPercent, suffix: 'Hz', rawVal: currentNote.freq, color: 'bg-blue-400', textColor: 'text-blue-400' },
                  { label: 'SAW', val: audioMetrics.saw, suffix: '%', color: 'bg-emerald-400', textColor: 'text-emerald-400' },
                  { label: 'LFO', val: audioMetrics.lfo, suffix: '%', color: 'bg-red-400', textColor: 'text-red-400' }
                ].map(m => (
                  <div key={m.label} className="flex flex-col gap-1.5 px-1">
                      <div className="flex justify-between items-baseline">
                        <span className={`text-[10px] font-black tracking-widest ${isActive ? m.textColor : 'text-white/20'}`}>{m.label}</span>
                        <span className={`text-[13px] font-mono font-bold ${isActive ? m.textColor : 'text-white/20'}`}>
                          {isActive ? (
                            m.label === 'FRQ' 
                              ? `${m.rawVal}${m.suffix}` 
                              : `${m.val}${m.suffix}`
                          ) : '--'}
                        </span>
                      </div>
                      <div className="h-0.5 bg-white/5 rounded-full overflow-hidden">
                        <div className={`h-full ${m.color} transition-all duration-300 ${isActive ? 'opacity-60' : 'opacity-0'}`}
                              style={{ width: `${m.val}%` }} />
                      </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Primary Interaction Controls */}
        <div className="w-full max-w-2xl bg-neutral-900/80 backdrop-blur-md rounded-2xl border border-white/10 p-3 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-3">
            <div className="relative">
              <button 
                className={`p-2.5 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 rounded-xl transition-all active:scale-95 group relative overflow-hidden flex items-center justify-center min-w-[55px] ${selectedCamera ? 'text-blue-400' : 'text-white/40'}`}
              >
                <DetailedCameraIcon size={18} className="opacity-80" />
                <select 
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" 
                  value={selectedCamera} 
                  onChange={(e) => setSelectedCamera(e.target.value)}
                >
                  {cameras.length === 0 && <option value="">NO SENSOR</option>}
                  {cameras.map((cam, idx) => (
                    <option key={cam.deviceId || idx} value={cam.deviceId}>{cam.label || `SENSOR ${idx + 1}`}</option>
                  ))}
                </select>
              </button>
            </div>
          </div>

          <div className="flex-1 px-8 sm:px-12 flex items-center">
            <input 
              type="range" min="20" max="240" value={sampleSize} 
              onChange={(e) => setSampleSize(parseInt(e.target.value))}
              className="yellow-slider w-full h-1 bg-yellow-400/20 rounded-lg appearance-none cursor-pointer accent-yellow-400" 
            />
          </div>

          <div className="flex items-center gap-3">
            <button onClick={() => isActive ? stopAudio() : initAudio()}
                    className={`p-2.5 rounded-xl transition-all border flex items-center justify-center min-w-[55px] h-[38px] active:scale-95 ${
                      isActive ? 'bg-red-500/20 text-red-400 border-red-500/30 hover:bg-red-500/30' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'
                    }`}>
              {isActive ? <Square size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
            </button>
          </div>
        </div>

        {/* Main Performance Row */}
        <div className="w-full max-w-2xl bg-neutral-900/40 backdrop-blur-sm rounded-2xl border border-white/5 p-2 flex justify-between items-center gap-2 shrink-0 overflow-x-auto no-scrollbar">
          <button onClick={cycleArpMode}
                  className={`flex-1 min-w-[120px] p-3 rounded-xl transition-all border flex items-center justify-center gap-2 text-[10px] font-black tracking-[0.2em] uppercase ${
                    arpMode !== 'OFF' 
                      ? 'bg-fuchsia-500/20 text-fuchsia-400 border-fuchsia-500/30' 
                      : 'bg-neutral-800/50 text-white/70 border-transparent hover:text-white/90'
                  }`}>
            {arpMode === 'OFF' && <ChevronsUpDown size={14} className="text-white/70" />}
            {arpMode === 'UP' && <ChevronUp size={14} />}
            {arpMode === 'UPDOWN' && <ChevronsUpDown size={14} />}
            {arpMode === 'DOWN' && <ChevronDown size={14} />}
            <span>{arpMode === 'OFF' ? 'ARP' : arpMode}</span>
          </button>

          <button onClick={() => setIsChordMode(!isChordMode)}
                  className={`flex-1 min-w-[100px] p-3 rounded-xl transition-all border flex items-center justify-center gap-2 text-[10px] font-black tracking-[0.2em] uppercase ${
                    isChordMode 
                      ? 'bg-purple-500/20 text-purple-400 border-purple-500/30' 
                      : 'bg-neutral-800/50 text-white/70 border-transparent hover:text-white/90'
                  }`}>
            <Music size={14} />
            <span>Chord</span>
          </button>

          <button onClick={() => setIsDiscreet(!isDiscreet)}
                  className={`flex-1 min-w-[110px] p-3 rounded-xl transition-all border flex items-center justify-center gap-2 text-[10px] font-black tracking-[0.2em] uppercase ${
                    !isDiscreet 
                      ? 'bg-orange-500/20 text-orange-400 border-orange-500/30' 
                      : 'bg-neutral-800/50 text-white/70 border-transparent hover:text-white/90'
                  }`}>
            <Zap size={14} />
            <span>GLISS</span>
          </button>
        </div>

        {/* Secondary Utility Row */}
        <div className="w-full max-w-2xl px-2 py-1 flex gap-2 shrink-0">
          <button onClick={() => setIsStabilized(!isStabilized)}
                  className={`flex-1 p-2 rounded-xl transition-all border flex items-center justify-center gap-2 text-[9px] font-black tracking-[0.2em] uppercase ${
                    isStabilized 
                      ? 'bg-blue-500/20 text-blue-400 border-blue-500/30' 
                      : 'bg-white/5 text-white/70 border-transparent hover:bg-white/10 hover:text-white/90'
                  }`}>
            {isStabilized ? <ShieldCheck size={12} /> : <ShieldAlert size={12} />}
            <span>STABILISE</span>
          </button>
        </div>

        {error && (
          <div className="absolute bottom-6 bg-red-500/20 text-red-400 px-6 py-3 rounded-full border border-red-500/30 text-[10px] font-black uppercase tracking-widest z-[100]">
            <Info size={14} className="inline mr-2" /> {error}
          </div>
        )}
      </main>
    </div>
  );
};

export default App;