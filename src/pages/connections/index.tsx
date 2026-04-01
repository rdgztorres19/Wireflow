import { useEffect, useState } from 'react';
import { Server, Plus, Wifi, WifiOff, TestTube, Trash2, Edit, Monitor } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ipcClient } from '@/lib/ipc-client';
import type { MachineConnection, Platform } from '../../../shared/types';
import { toast } from 'sonner';

const OS_LABELS: Record<Platform, string> = {
  darwin: 'macOS',
  linux: 'Linux',
  win32: 'Windows',
};

export default function ConnectionsPage() {
  const [connections, setConnections] = useState<MachineConnection[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [testing, setTesting] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [type, setType] = useState<'local' | 'ssh'>('local');
  const [host, setHost] = useState('localhost');
  const [port, setPort] = useState(22);
  const [username, setUsername] = useState('');
  const [authMethod, setAuthMethod] = useState<'password' | 'key' | 'agent'>('key');
  const [keyPath, setKeyPath] = useState('~/.ssh/id_rsa');
  const [password, setPassword] = useState('');

  useEffect(() => {
    loadConnections();
  }, []);

  const loadConnections = async () => {
    const conns = await ipcClient.listConnections();
    setConnections(conns);
  };

  const resetForm = () => {
    setName('');
    setType('local');
    setHost('localhost');
    setPort(22);
    setUsername('');
    setAuthMethod('key');
    setKeyPath('~/.ssh/id_rsa');
    setPassword('');
    setEditingId(null);
  };

  const handleSubmit = async () => {
    const connection: MachineConnection = {
      id: editingId || `conn-${Date.now()}`,
      name,
      type,
      host: type === 'local' ? 'localhost' : host,
      port: type === 'local' ? 0 : port,
      username: type === 'local' ? '' : username,
      authMethod: type === 'local' ? 'agent' : authMethod,
      keyPath: authMethod === 'key' ? keyPath : undefined,
      password: authMethod === 'password' ? password : undefined,
      status: 'disconnected',
    };

    if (editingId) {
      await ipcClient.updateConnection(connection);
      toast.success('Connection updated');
    } else {
      await ipcClient.addConnection(connection);
      toast.success('Connection added');
    }

    setShowForm(false);
    resetForm();
    await loadConnections();
  };

  const handleEdit = (conn: MachineConnection) => {
    setName(conn.name);
    setType(conn.type);
    setHost(conn.host);
    setPort(conn.port);
    setUsername(conn.username);
    setAuthMethod(conn.authMethod);
    setKeyPath(conn.keyPath || '~/.ssh/id_rsa');
    setPassword(conn.password || '');
    setEditingId(conn.id);
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    await ipcClient.deleteConnection(id);
    toast.success('Connection deleted');
    await loadConnections();
  };

  const handleTest = async (id: string) => {
    setTesting(id);
    const result = await ipcClient.testConnection(id);
    if (result.success) {
      toast.success(`Connected successfully! OS: ${result.os}`);
    } else {
      toast.error(`Connection failed: ${result.error}`);
    }
    setTesting(null);
    await loadConnections();
  };

  return (
    <div className="container-fluid space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Connections</h1>
          <p className="text-sm text-muted-foreground mt-1">Manage local and SSH machine connections</p>
        </div>
        <button
          className="cursor-pointer inline-flex items-center gap-2 h-8.5 px-3 rounded-md text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs"
          onClick={() => { resetForm(); setShowForm(true); }}
        >
          <Plus className="size-4" />
          Add Connection
        </button>
      </div>

      {/* Add/Edit Form */}
      {showForm && (
        <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-4">
          <h3 className="text-base font-semibold">{editingId ? 'Edit Connection' : 'New Connection'}</h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Name</label>
              <input
                className="flex w-full bg-background border border-input shadow-xs h-8.5 px-3 text-sm rounded-md focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                placeholder="My Server"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Type</label>
              <select
                className="flex w-full bg-background border border-input shadow-xs h-8.5 px-3 text-sm rounded-md focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                value={type}
                onChange={(e) => setType(e.target.value as 'local' | 'ssh')}
              >
                <option value="local">Local Machine</option>
                <option value="ssh">SSH Remote</option>
              </select>
            </div>
          </div>

          {type === 'ssh' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Host</label>
                <input
                  className="flex w-full bg-background border border-input shadow-xs h-8.5 px-3 text-sm rounded-md focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                  placeholder="192.168.1.100"
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Port</label>
                <input
                  type="number"
                  className="flex w-full bg-background border border-input shadow-xs h-8.5 px-3 text-sm rounded-md focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                  value={port}
                  onChange={(e) => setPort(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Username</label>
                <input
                  className="flex w-full bg-background border border-input shadow-xs h-8.5 px-3 text-sm rounded-md focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                  placeholder="root"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Auth Method</label>
                <select
                  className="flex w-full bg-background border border-input shadow-xs h-8.5 px-3 text-sm rounded-md focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                  value={authMethod}
                  onChange={(e) => setAuthMethod(e.target.value as 'password' | 'key' | 'agent')}
                >
                  <option value="key">SSH Key</option>
                  <option value="password">Password</option>
                  <option value="agent">SSH Agent</option>
                </select>
              </div>
              {authMethod === 'key' && (
                <div className="space-y-1.5 md:col-span-2">
                  <label className="text-sm font-medium">Key Path</label>
                  <input
                    className="flex w-full bg-background border border-input shadow-xs h-8.5 px-3 text-sm rounded-md focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                    placeholder="~/.ssh/id_rsa"
                    value={keyPath}
                    onChange={(e) => setKeyPath(e.target.value)}
                  />
                </div>
              )}
              {authMethod === 'password' && (
                <div className="space-y-1.5 md:col-span-2">
                  <label className="text-sm font-medium">Password</label>
                  <input
                    type="password"
                    className="flex w-full bg-background border border-input shadow-xs h-8.5 px-3 text-sm rounded-md focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button
              className="cursor-pointer inline-flex items-center gap-2 h-8.5 px-3 rounded-md text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs"
              onClick={handleSubmit}
            >
              {editingId ? 'Update' : 'Add'} Connection
            </button>
            <button
              className="cursor-pointer inline-flex items-center gap-2 h-8.5 px-3 rounded-md text-sm font-medium border border-input bg-background hover:bg-accent shadow-xs"
              onClick={() => { setShowForm(false); resetForm(); }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Connection List */}
      <div className="space-y-3">
        {connections.length === 0 && !showForm && (
          <div className="rounded-xl border border-border bg-card p-12 shadow-xs text-center">
            <Server className="size-10 text-muted-foreground/30 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">No connections configured</p>
            <p className="text-xs text-muted-foreground/60 mt-1">Add a local or SSH connection to get started</p>
          </div>
        )}

        {connections.map((conn) => (
          <div key={conn.id} className="rounded-xl border border-border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className={cn(
                  'size-10 rounded-lg flex items-center justify-center',
                  conn.status === 'connected' ? 'bg-green-500/10' : 'bg-zinc-500/10',
                )}>
                  {conn.type === 'local' ? (
                    <Monitor className={cn('size-5', conn.status === 'connected' ? 'text-green-500' : 'text-muted-foreground')} />
                  ) : (
                    <Server className={cn('size-5', conn.status === 'connected' ? 'text-green-500' : 'text-muted-foreground')} />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm">{conn.name}</span>
                    <span className={cn(
                      'inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded-md',
                      conn.status === 'connected' && 'bg-green-500/10 text-green-600 dark:text-green-400',
                      conn.status === 'disconnected' && 'bg-zinc-500/10 text-muted-foreground',
                      conn.status === 'error' && 'bg-red-500/10 text-red-600 dark:text-red-400',
                      conn.status === 'connecting' && 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-400',
                    )}>
                      {conn.status === 'connected' ? <Wifi className="size-3" /> : <WifiOff className="size-3" />}
                      {conn.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                    <span className="uppercase">{conn.type}</span>
                    {conn.type === 'ssh' && <span>{conn.username}@{conn.host}:{conn.port}</span>}
                    {conn.os && <span>({OS_LABELS[conn.os]})</span>}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  className={cn(
                    'cursor-pointer size-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-accent hover:text-foreground transition-colors',
                    testing === conn.id && 'animate-pulse',
                  )}
                  onClick={() => handleTest(conn.id)}
                  disabled={testing === conn.id}
                  title="Test Connection"
                >
                  <TestTube className="size-4" />
                </button>
                <button
                  className="cursor-pointer size-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                  onClick={() => handleEdit(conn)}
                  title="Edit"
                >
                  <Edit className="size-4" />
                </button>
                <button
                  className="cursor-pointer size-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                  onClick={() => handleDelete(conn.id)}
                  title="Delete"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
            {conn.error && (
              <div className="mt-2 text-xs text-red-500 bg-red-500/10 rounded-md px-3 py-1.5">
                {conn.error}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
