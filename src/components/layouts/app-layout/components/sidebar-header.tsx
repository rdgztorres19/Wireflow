import { Shield } from 'lucide-react';
import { Link } from 'react-router-dom';

export function SidebarHeader() {
  return (
    <div className="mb-3.5">
      <div className="flex items-center gap-2.5 px-3.5 h-[70px]">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="size-[42px] rounded-xl bg-primary/10 flex items-center justify-center">
            <Shield className="size-6 text-primary" />
          </div>
          <span className="text-mono font-semibold text-sm">HTTP Observer</span>
        </Link>
      </div>
    </div>
  );
}
