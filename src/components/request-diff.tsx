import { X } from 'lucide-react';
import type { CapturedExchange } from '../../shared/types';

interface RequestDiffProps {
  left: CapturedExchange;
  right: CapturedExchange;
  onClose: () => void;
}

export function RequestDiff({ left, right, onClose }: RequestDiffProps) {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-8">
      <div className="bg-background rounded-xl border border-border shadow-lg w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <h2 className="text-base font-semibold">Request Comparison</h2>
          <button className="cursor-pointer text-muted-foreground hover:text-foreground" onClick={onClose}><X className="size-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto grid grid-cols-2 divide-x divide-border">
          <DiffColumn exchange={left} label="Request A" />
          <DiffColumn exchange={right} label="Request B" />
        </div>
      </div>
    </div>
  );
}

function DiffColumn({ exchange, label }: { exchange: CapturedExchange; label: string }) {
  return (
    <div className="p-4 space-y-3 text-xs">
      <div className="font-semibold text-sm text-muted-foreground">{label}</div>
      <div>
        <div className="text-muted-foreground uppercase text-[10px] font-bold mb-1">Method & URL</div>
        <div className="font-mono bg-muted/30 p-2 rounded break-all"><span className="font-bold">{exchange.request.method}</span> {exchange.request.fullUrl}</div>
      </div>
      {exchange.response && (
        <div>
          <div className="text-muted-foreground uppercase text-[10px] font-bold mb-1">Status</div>
          <div className="font-mono">{exchange.response.statusCode} {exchange.response.statusText} ({exchange.response.duration}ms)</div>
        </div>
      )}
      <div>
        <div className="text-muted-foreground uppercase text-[10px] font-bold mb-1">Request Headers</div>
        <div className="bg-muted/30 p-2 rounded space-y-0.5">
          {Object.entries(exchange.request.headers).map(([k, v]) => (<div key={k} className="font-mono"><span className="text-blue-500">{k}:</span> {v}</div>))}
        </div>
      </div>
      {Object.keys(exchange.request.queryParams).length > 0 && (
        <div>
          <div className="text-muted-foreground uppercase text-[10px] font-bold mb-1">Query Params</div>
          <div className="bg-muted/30 p-2 rounded space-y-0.5">
            {Object.entries(exchange.request.queryParams).map(([k, v]) => (<div key={k} className="font-mono"><span className="text-purple-500">{k}</span>={v}</div>))}
          </div>
        </div>
      )}
      {exchange.request.body && (
        <div>
          <div className="text-muted-foreground uppercase text-[10px] font-bold mb-1">Request Body</div>
          <pre className="bg-muted/30 p-2 rounded font-mono whitespace-pre-wrap break-all max-h-40 overflow-y-auto">{tryFormat(exchange.request.body)}</pre>
        </div>
      )}
      {exchange.response?.body && (
        <div>
          <div className="text-muted-foreground uppercase text-[10px] font-bold mb-1">Response Body</div>
          <pre className="bg-muted/30 p-2 rounded font-mono whitespace-pre-wrap break-all max-h-40 overflow-y-auto">{tryFormat(exchange.response.body)}</pre>
        </div>
      )}
    </div>
  );
}

function tryFormat(str: string): string {
  try { return JSON.stringify(JSON.parse(str), null, 2); } catch { return str; }
}
