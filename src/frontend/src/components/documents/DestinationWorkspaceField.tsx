import React from 'react';
import { Building2, ChevronDown, ChevronUp, Lock } from 'lucide-react';
import { Organization } from '../../types';

interface DestinationWorkspaceFieldProps {
  organizations: Organization[];
  selectedOrgId: string;
  personalOrgId?: string | null;
  onChange: (orgId: string) => void;
  isExpanded: boolean;
  onToggle: () => void;
  allowEmptyPersonalOption?: boolean;
  selectTestId?: string;
  focusClass?: string;
}

export const DestinationWorkspaceField: React.FC<DestinationWorkspaceFieldProps> = ({
  organizations,
  selectedOrgId,
  personalOrgId,
  onChange,
  isExpanded,
  onToggle,
  allowEmptyPersonalOption = false,
  selectTestId = 'destination-workspace-select',
  focusClass = 'focus:border-blue-600',
}) => {
  const selectedOrg = organizations.find((o) => o.id === selectedOrgId) || null;
  const isPersonal = Boolean(
    !selectedOrgId || (personalOrgId && selectedOrgId === personalOrgId)
  );
  const displayName = selectedOrg
    ? selectedOrg.name
    : allowEmptyPersonalOption
    ? 'Personal Workspace'
    : organizations[0]?.name || 'Personal Workspace';

  return (
    <div className="bg-slate-50 border border-slate-200 px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 text-xs">
          {isPersonal ? (
            <Lock className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
          ) : (
            <Building2 className="w-3.5 h-3.5 text-indigo-600 flex-shrink-0" />
          )}
          <span className="font-semibold text-slate-600 flex-shrink-0">
            Destination Workspace{isExpanded ? '' : ':'}
          </span>
          {!isExpanded && (
            <span className="font-semibold text-slate-900 truncate">
              {displayName}
              <span className="ml-1 font-normal text-slate-500">
                ({isPersonal ? 'Personal' : 'Shared'})
              </span>
            </span>
          )}
        </div>
        <button
          type="button"
          data-testid="toggle-destination-workspace-btn"
          onClick={onToggle}
          className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-300 transition-colors cursor-pointer flex-shrink-0"
          title={isExpanded ? 'Hide Destination Workspace selector' : 'Show Destination Workspace selector'}
        >
          {isExpanded ? (
            <>
              <span>Hide</span>
              <ChevronUp className="w-3.5 h-3.5" />
            </>
          ) : (
            <>
              <span>Show</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      </div>

      {isExpanded && (
        <select
          value={selectedOrgId}
          data-testid={selectTestId}
          onChange={(e) => onChange(e.target.value)}
          className={`mt-2 w-full text-xs border border-slate-300 px-2.5 py-1.5 bg-white text-slate-900 outline-none ${focusClass}`}
        >
          {allowEmptyPersonalOption && !personalOrgId && (
            <option value="">Personal Workspace (Private)</option>
          )}
          {organizations.map((org) => {
            const isPers = personalOrgId === org.id;
            return (
              <option key={org.id} value={org.id}>
                {isPers
                  ? `${org.name} (Personal Workspace)`
                  : `${org.name} (Shared Workspace)`}
              </option>
            );
          })}
        </select>
      )}
    </div>
  );
};
