import React, { useState } from 'react';
import {
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  Crown,
  Shield,
  Users,
  Search,
  Building2,
} from 'lucide-react';
import { api } from '../../api/client';
import { Organization, User } from '../../types';

export interface OrganizationTokensPageProps {
  currentUser: User | null;
  organizations: Organization[];
  onRefreshOrganizations: () => Promise<void>;
  onOpenJoinOrganization?: () => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export const OrganizationTokensPage: React.FC<OrganizationTokensPageProps> = ({
  currentUser,
  organizations,
  onRefreshOrganizations,
  onOpenJoinOrganization,
  showToast,
}) => {
  const [searchFilter, setSearchFilter] = useState('');
  const [copiedTokenId, setCopiedTokenId] = useState<string | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);

  const isPersonalWorkspace = (org: Organization) =>
    Boolean(currentUser?.username && org.name === `${currentUser.username}_workspace`) ||
    org.name.endsWith('_workspace');

  // Personal workspaces are strictly private and have no join tokens
  const tokenOrganizations = organizations.filter((org) => !isPersonalWorkspace(org));

  const filteredTokenOrgs = tokenOrganizations.filter((org) => {
    if (!searchFilter.trim()) return true;
    const q = searchFilter.toLowerCase();
    return (
      org.name.toLowerCase().includes(q) ||
      (org.join_code && org.join_code.toLowerCase().includes(q))
    );
  });

  const handleCopyJoinToken = (org: Organization) => {
    if (org.join_code) {
      navigator.clipboard.writeText(org.join_code);
      setCopiedTokenId(org.id);
      showToast(`Join token for "${org.name}" copied to clipboard!`, 'success');
      setTimeout(() => setCopiedTokenId(null), 2000);
    }
  };

  const handleRegenerateToken = async (org: Organization) => {
    if (
      !window.confirm(
        `Regenerate join token for "${org.name}"? Existing invitations with the old token will stop working.`
      )
    ) {
      return;
    }
    try {
      setRegeneratingId(org.id);
      await api.regenerateOrganizationJoinToken(org.id);
      showToast(`New join token generated for "${org.name}"!`, 'success');
      await onRefreshOrganizations();
    } catch (err: any) {
      showToast(err.message || 'Failed to regenerate token', 'error');
    } finally {
      setRegeneratingId(null);
    }
  };

  return (
    <div
      data-testid="all-tokens-page"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 w-full space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <KeyRound className="w-6 h-6 text-indigo-600" />
            <span>All Organization Tokens</span>
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            View, copy, and manage invitation tokens across your shared organizations.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {onOpenJoinOrganization && (
            <button
              type="button"
              onClick={onOpenJoinOrganization}
              className="flex items-center space-x-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl shadow-2xs transition-colors cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
              <span>Join with Token</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRefreshOrganizations}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Search tokens by organization name or token..."
            className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 shadow-2xs transition-all"
          />
        </div>
        <div className="text-xs text-slate-500">
          Shared Organization Tokens: <strong className="text-slate-800">{tokenOrganizations.length}</strong>
        </div>
      </div>

      {/* Tokens Only List */}
      {filteredTokenOrgs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center max-w-xl mx-auto space-y-3">
          <div className="w-11 h-11 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center mx-auto">
            <KeyRound className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold text-slate-900">
            {searchFilter ? 'No matching tokens found' : 'No shared organization tokens yet'}
          </h3>
          <p className="text-xs text-slate-500">
            {searchFilter
              ? 'Try another organization name or token code.'
              : 'Create or join a shared organization to view its invitation token here. Private personal workspaces do not have join tokens.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTokenOrgs.map((org) => {
            const isOwner = Boolean(
              org.is_creator ||
                (org.created_by && currentUser?.id && org.created_by === currentUser.id) ||
                org.user_role === 'owner'
            );
            const isManager = org.user_role === 'manager';

            return (
              <div
                key={org.id}
                className="bg-white border border-slate-200 hover:border-slate-300 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3 transition-all"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 shrink-0">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 truncate">{org.name}</h3>
                  </div>

                  <span
                    className={`text-[12px] font-medium px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0 ${
                      isOwner
                        ? 'bg-purple-100 text-purple-800'
                        : isManager
                        ? 'bg-indigo-100 text-indigo-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {isOwner ? (
                      <Crown className="w-3 h-3 text-purple-600" />
                    ) : isManager ? (
                      <Shield className="w-3 h-3 text-indigo-600" />
                    ) : (
                      <Users className="w-3 h-3 text-slate-500" />
                    )}
                    {isOwner ? 'Creator' : isManager ? 'Manager' : 'Member'}
                  </span>
                </div>

                <div className="bg-slate-900 text-white rounded-xl px-3.5 py-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11.5px] text-indigo-300 uppercase tracking-wider font-medium">
                      Join Token
                    </div>
                    <div className="font-mono text-sm font-bold text-emerald-300 tracking-wider mt-0.5 truncate">
                      {org.join_code || '••••••••'}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyJoinToken(org)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors cursor-pointer"
                      title="Copy join token"
                    >
                      {copiedTokenId === org.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>

                    {isOwner && (
                      <button
                        type="button"
                        disabled={regeneratingId === org.id}
                        onClick={() => handleRegenerateToken(org)}
                        className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                        title="Regenerate join token"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${regeneratingId === org.id ? 'animate-spin' : ''}`}
                        />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
