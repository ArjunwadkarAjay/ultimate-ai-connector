import { Cpu, HardDrive, Shield, Activity, BarChart3, Globe, Zap, Layers } from 'lucide-react';

interface SystemDetailsProps {
  resolvedConfig: any;
  isInitializing: boolean;
}

export function SystemDetails({ resolvedConfig, isInitializing }: SystemDetailsProps) {
  if (isInitializing) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-muted-foreground animate-in fade-in duration-500">
        <div className="h-8 w-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-medium">Fetching real-time engine state...</p>
      </div>
    );
  }

  if (!resolvedConfig) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-6 text-muted-foreground animate-in fade-in duration-500">
        <div className="bg-muted p-6 rounded-full">
          <Activity size={48} className="opacity-20" />
        </div>
        <div className="text-center space-y-2">
          <h3 className="text-xl font-bold text-foreground">Engine Offline</h3>
          <p className="max-w-xs text-sm leading-relaxed">
            Connect the engine from the sidebar to see real-time hardware routing and model diagnostics.
          </p>
        </div>
      </div>
    );
  }

  const { tier, tierName, engine, model, device, maxContextWindow, resolvedModelUrl, urlSource } = resolvedConfig;

  const DetailCard = ({ icon: Icon, title, value, subtext, color }: any) => (
    <div className="bg-card border border-border rounded-xl p-5 shadow-sm hover:shadow-md transition-all hover:border-primary/20 group">
      <div className="flex items-start justify-between mb-3">
        <div className={`p-2 rounded-lg ${color || 'bg-primary/10 text-primary'}`}>
          <Icon size={20} />
        </div>
        <div className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground/50 group-hover:text-primary/50 transition-colors">
          Diagnostic
        </div>
      </div>
      <div>
        <h4 className="text-sm font-semibold text-muted-foreground mb-1">{title}</h4>
        <div className="text-lg font-bold tracking-tight text-foreground truncate">{value}</div>
        {subtext && <div className="text-[11px] text-muted-foreground mt-1 font-medium">{subtext}</div>}
      </div>
    </div>
  );

  return (
    <div className="h-full overflow-y-auto custom-scrollbar pr-2">
      <div className="mb-8">
        <h2 className="text-2xl font-bold tracking-tight mb-2 flex items-center gap-3">
          <Activity className="text-primary" /> Engine Diagnostics
        </h2>
        <p className="text-muted-foreground">Detailed runtime configuration and hardware routing snapshot.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <DetailCard
          icon={Layers}
          title="Active Tier"
          value={tierName}
          subtext={`Tier ID: ${tier}`}
          color="bg-blue-500/10 text-blue-500"
        />
        <DetailCard
          icon={Zap}
          title="Inference Engine"
          value={engine.toUpperCase()}
          subtext={urlSource === 'tier-override' ? 'Using Tier Override' : 'Using Registry Model'}
          color="bg-yellow-500/10 text-yellow-500"
        />
        <DetailCard
          icon={Globe}
          title="Model Cloud Fallback"
          value={resolvedConfig.isCloudFallback ? 'ACTIVE' : 'INACTIVE'}
          subtext={resolvedConfig.isCloudFallback ? 'Remote API processing' : 'Local hardware processing'}
          color={resolvedConfig.isCloudFallback ? 'bg-orange-500/10 text-orange-500' : 'bg-green-500/10 text-green-500'}
        />
        <DetailCard
          icon={BarChart3}
          title="Context Window"
          value={`${maxContextWindow} tokens`}
          subtext={`Model Native: ${model.nativeContextWindow}`}
          color="bg-purple-500/10 text-purple-500"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <section className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
          <div className="bg-muted/50 px-6 py-4 border-b border-border flex items-center gap-2">
            <Cpu size={18} className="text-primary" />
            <h3 className="font-bold text-sm uppercase tracking-wider">Device Profile</h3>
          </div>
          <div className="p-6 grid grid-cols-2 gap-y-6 gap-x-4">
            <div>
              <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">Total Memory</label>
              <div className="text-lg font-mono font-bold leading-none">{device.totalMemoryGB} GB</div>
            </div>
            <div>
              <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">Active Memory (75%)</label>
              <div className="text-lg font-mono font-bold leading-none text-primary">{device.activeMemoryMB} MB</div>
            </div>
            <div>
              <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">Logical Cores</label>
              <div className="text-lg font-mono font-bold leading-none">{device.logicalCores} vCPUs</div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">Capabilities</label>
              <div className="flex flex-wrap gap-2">
                <CapabilityBadge label="WebGPU" active={device.hasWebGPU} />
                <CapabilityBadge label="WASM SIMD" active={device.hasWasmSIMD} />
                <CapabilityBadge label="SharedArrayBuffer" active={device.hasSharedArrayBuffer} />
              </div>
            </div>
          </div>
        </section>

        <section className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
          <div className="bg-muted/50 px-6 py-4 border-b border-border flex items-center gap-2">
            <HardDrive size={18} className="text-primary" />
            <h3 className="font-bold text-sm uppercase tracking-wider">Model Specification</h3>
          </div>
          <div className="p-6 space-y-4">
            <div className="flex justify-between items-end border-b border-border pb-3">
              <div>
                <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-0.5">Model Name</label>
                <div className="text-lg font-bold leading-none">{model.name}</div>
              </div>
              <div className="text-right">
                <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-0.5">Parameters</label>
                <div className="text-sm font-mono font-bold bg-secondary px-2 py-0.5 rounded">{model.parametersBillion}B</div>
              </div>
            </div>
            
            <div className="grid grid-cols-2 gap-4 pt-2">
              <div>
                <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">Family</label>
                <div className="text-sm font-semibold capitalize">{model.family}</div>
              </div>
              <div>
                <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-1">Download Size</label>
                <div className="text-sm font-semibold">{model.size}</div>
              </div>
            </div>

            <div className="pt-4 mt-2">
              <label className="text-[10px] uppercase font-bold text-muted-foreground block mb-2">Resolved Resource URL</label>
              <div className="bg-muted p-2.5 rounded-lg border border-border/50 break-all text-[10px] font-mono text-muted-foreground/80 leading-relaxed cursor-default hover:text-foreground transition-colors overflow-hidden max-h-20 overflow-y-auto">
                {resolvedModelUrl || 'Registry ID: ' + model.id}
              </div>
            </div>
          </div>
        </section>
      </div>
      
      <div className="bg-primary/5 border border-primary/10 rounded-xl p-6 flex items-start gap-4">
        <Shield className="text-primary shrink-0 mt-1" size={24} />
        <div>
          <h4 className="font-bold text-foreground">Privacy Guaranteed</h4>
          <p className="text-sm text-muted-foreground leading-relaxed mt-1">
            This engine is running locally on your hardware. No prompts or data are uploaded to external servers unless "Cloud Fallback" is explicitly active.
          </p>
        </div>
      </div>
    </div>
  );
}

function CapabilityBadge({ label, active }: { label: string; active: boolean }) {
  return (
    <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border flex items-center gap-1 ${
      active 
        ? 'bg-green-500/10 text-green-600 border-green-500/20' 
        : 'bg-muted text-muted-foreground border-border'
    }`}>
      {active ? '✅' : '❌'} {label}
    </span>
  );
}
