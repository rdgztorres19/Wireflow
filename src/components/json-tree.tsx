import { useState } from 'react';
import { ChevronRight, ChevronDown, Copy } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

interface JsonTreeProps {
  data: unknown;
  path?: string;
  defaultExpanded?: boolean;
  level?: number;
}

export function JsonTree({ data, path = '', defaultExpanded = true, level = 0 }: JsonTreeProps) {
  if (data === null) return <span className="text-zinc-500">null</span>;
  if (data === undefined) return <span className="text-zinc-500">undefined</span>;
  if (typeof data === 'boolean') return <span className="text-orange-500">{String(data)}</span>;
  if (typeof data === 'number') return <span className="text-blue-500">{data}</span>;
  if (typeof data === 'string') {
    return (
      <span
        className="text-green-500 cursor-pointer hover:underline"
        onClick={() => { navigator.clipboard.writeText(data); toast.success('Value copied'); }}
        title={`Click to copy. Path: ${path}`}
      >
        &quot;{data.length > 200 ? data.substring(0, 200) + '...' : data}&quot;
      </span>
    );
  }
  if (Array.isArray(data)) return <JsonArrayNode data={data} path={path} defaultExpanded={defaultExpanded && level < 2} level={level} />;
  if (typeof data === 'object') return <JsonObjectNode data={data as Record<string, unknown>} path={path} defaultExpanded={defaultExpanded && level < 2} level={level} />;
  return <span>{String(data)}</span>;
}

function JsonObjectNode({ data, path, defaultExpanded, level }: { data: Record<string, unknown>; path: string; defaultExpanded: boolean; level: number }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const keys = Object.keys(data);
  if (keys.length === 0) return <span className="text-muted-foreground">{'{}'}</span>;
  return (
    <span>
      <button className="cursor-pointer inline-flex items-center" onClick={() => setExpanded(!expanded)}>
        {expanded ? <ChevronDown className="size-3 text-muted-foreground" /> : <ChevronRight className="size-3 text-muted-foreground" />}
        <span className="text-muted-foreground text-[10px] ml-0.5">{'{'} {keys.length} keys {'}'}</span>
      </button>
      {expanded && (
        <div className="ml-4 border-l border-border/50 pl-2">
          {keys.map((key) => (
            <div key={key} className="py-0.5">
              <span className="text-foreground font-medium">{key}</span>
              <span className="text-muted-foreground">: </span>
              <JsonTree data={data[key]} path={path ? `${path}.${key}` : key} defaultExpanded={level < 1} level={level + 1} />
            </div>
          ))}
        </div>
      )}
    </span>
  );
}

function JsonArrayNode({ data, path, defaultExpanded, level }: { data: unknown[]; path: string; defaultExpanded: boolean; level: number }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  if (data.length === 0) return <span className="text-muted-foreground">{'[]'}</span>;
  return (
    <span>
      <button className="cursor-pointer inline-flex items-center" onClick={() => setExpanded(!expanded)}>
        {expanded ? <ChevronDown className="size-3 text-muted-foreground" /> : <ChevronRight className="size-3 text-muted-foreground" />}
        <span className="text-muted-foreground text-[10px] ml-0.5">{'['} {data.length} items {']'}</span>
      </button>
      {expanded && (
        <div className="ml-4 border-l border-border/50 pl-2">
          {data.map((item, idx) => (
            <div key={idx} className="py-0.5">
              <span className="text-muted-foreground text-[10px] mr-1">{idx}:</span>
              <JsonTree data={item} path={`${path}[${idx}]`} defaultExpanded={level < 1} level={level + 1} />
            </div>
          ))}
        </div>
      )}
    </span>
  );
}

export function JsonTreeViewer({ body, contentType }: { body: string; contentType?: string }) {
  const [viewMode, setViewMode] = useState<'tree' | 'raw'>('tree');

  let parsed: unknown = null;
  if (contentType?.includes('json') || body.trim().startsWith('{') || body.trim().startsWith('[')) {
    try { parsed = JSON.parse(body); } catch { /* not valid JSON */ }
  }

  if (!parsed) {
    return <pre className="text-xs font-mono overflow-x-auto whitespace-pre-wrap break-all max-h-[300px] overflow-y-auto">{body}</pre>;
  }

  return (
    <div>
      <div className="flex items-center gap-1 mb-2">
        <button className={cn('text-[10px] px-1.5 py-0.5 rounded cursor-pointer', viewMode === 'tree' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent')} onClick={() => setViewMode('tree')}>Tree</button>
        <button className={cn('text-[10px] px-1.5 py-0.5 rounded cursor-pointer', viewMode === 'raw' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent')} onClick={() => setViewMode('raw')}>Raw</button>
        <button className="cursor-pointer ml-auto text-muted-foreground hover:text-foreground" onClick={() => { navigator.clipboard.writeText(JSON.stringify(parsed, null, 2)); toast.success('JSON copied'); }}>
          <Copy className="size-3" />
        </button>
      </div>
      {viewMode === 'tree' ? (
        <div className="text-xs font-mono max-h-[300px] overflow-y-auto"><JsonTree data={parsed} /></div>
      ) : (
        <pre className="text-xs font-mono overflow-x-auto whitespace-pre-wrap break-all max-h-[300px] overflow-y-auto text-foreground">{JSON.stringify(parsed, null, 2)}</pre>
      )}
    </div>
  );
}
