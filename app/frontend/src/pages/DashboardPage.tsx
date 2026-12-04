import React, { useState, useEffect, useRef } from 'react';
import { useDashboard, useApplications } from '../hooks/useApplications';
import { useTasks } from '../hooks/useTasks';
import { usePreferences } from '../hooks/usePreferences';
import { useConnections } from '../hooks/useConnections';
import { useToast } from '../context/ToastContext';
import { Button, Input, Select, Modal } from '../components/ui';
import { ExternalLink, Sparkles, Eye, EyeOff, BrainCircuit, Globe, LayoutDashboard } from 'lucide-react';
import { BotSetupModal } from '../components/common/BotSetupModal';
import { MultiPlatformTrainingHub } from '../components/common/MultiPlatformTrainingHub';
import { playRetroSound } from '../utils/soundEffects';
import type { PlatformName } from '../types';

export interface DashboardPageProps {
  defaultTab?: 'overview' | 'training' | 'connections';
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ defaultTab = 'overview' }) => {
  const [activeMainTab, setActiveMainTab] = useState<'overview' | 'training' | 'connections'>(defaultTab);
  const { metrics, error: dashError } = useDashboard();
  const {
    currentTask,
    actionLoading,
    error: taskError,
    startTask,
    cancelTask,
    retryTask,
  } = useTasks();

  const {
    connections,
    loading: connectionsLoading,
    actionLoading: actionPlatform,
    error: connError,
    refreshConnections,
    openPortal,
    connectPlatform,
    connectAllPlatforms,
    syncFromEnv,
    verifyConnection,
    retryConnection,
    disconnectPlatform,
  } = useConnections();

  const { preferences } = usePreferences();
  const { showToast } = useToast();

  // Applications table state
  const [portalFilter, setPortalFilter] = useState<string>('all');
  const {
    applications,
    total,
    totalPages,
    page,
    setPage,
    updateFilters,
    loading: appsLoading,
  } = useApplications({ pageSize: 10 });

  // Platform Connection & Permission Modal State
  const [connectModalPortal, setConnectModalPortal] = useState<any | null>(null);
  const [connectEmail, setConnectEmail] = useState<string>('');
  const [connectPassword, setConnectPassword] = useState<string>('');
  const [showModalPassword, setShowModalPassword] = useState<boolean>(false);
  const [connectPermissionGranted, setConnectPermissionGranted] = useState<boolean>(true);
  const [connectModalSubmitting, setConnectModalSubmitting] = useState<boolean>(false);

  // Bot Setup & Auto-Fill Modal State
  const [isSetupModalOpen, setIsSetupModalOpen] = useState(false);

  // Task Launch Modal & Form State
  const [isLaunchModalOpen, setIsLaunchModalOpen] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformName | 'All Platforms'>('All Platforms');
  const [taskType, setTaskType] = useState<'job_apply' | 'profile_update' | 'screening_test'>('job_apply');
  const [keywords, setKeywords] = useState<string[]>([]);
  const [keywordInput, setKeywordInput] = useState('');
  const [locations, setLocations] = useState<string[]>([]);
  const [locationInput, setLocationInput] = useState('');
  const [maxApplications, setMaxApplications] = useState<number>(25);
  const [dryRun, setDryRun] = useState<boolean>(true);
  const [confirmLiveSubmission, setConfirmLiveSubmission] = useState<boolean>(false);
  const [force, setForce] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Sync saved user preferences
  const preferencesSyncedRef = useRef(false);
  useEffect(() => {
    if (preferences && !preferencesSyncedRef.current) {
      preferencesSyncedRef.current = true;
      if (preferences.targetTitles && preferences.targetTitles.length > 0) {
        setKeywords(preferences.targetTitles);
      }
      if (preferences.targetLocations && preferences.targetLocations.length > 0) {
        setLocations(preferences.targetLocations);
      }
      if (preferences.dailyApplicationLimit) {
        setMaxApplications(preferences.dailyApplicationLimit);
      }
      if (preferences.selectedPlatforms && preferences.selectedPlatforms.length > 0) {
        setSelectedPlatform(preferences.selectedPlatforms[0]);
      }
    }
  }, [preferences]);

  // Handle portal filter change
  const handlePortalFilterChange = (val: string) => {
    setPortalFilter(val);
    updateFilters({ platform: val === 'all' ? undefined : val });
  };

  // Keyword tag handlers
  const handleAddKeyword = (e?: React.KeyboardEvent | React.MouseEvent) => {
    if (e && 'key' in e && e.key !== 'Enter') return;
    if (e) e.preventDefault();
    const val = keywordInput.trim();
    if (val && !keywords.includes(val)) {
      setKeywords((prev) => [...prev, val]);
      setKeywordInput('');
      setValidationError(null);
    }
  };

  const handleRemoveKeyword = (tag: string) => {
    setKeywords((prev) => prev.filter((k) => k !== tag));
  };

  // Location tag handlers
  const handleAddLocation = (e?: React.KeyboardEvent | React.MouseEvent) => {
    if (e && 'key' in e && e.key !== 'Enter') return;
    if (e) e.preventDefault();
    const val = locationInput.trim();
    if (val && !locations.includes(val)) {
      setLocations((prev) => [...prev, val]);
      setLocationInput('');
    }
  };

  const handleRemoveLocation = (tag: string) => {
    setLocations((prev) => prev.filter((l) => l !== tag));
  };

  // Handle start bot automation directly from setup modal
  const handleStartBotFromSetup = async (options?: { platform?: string; dryRun?: boolean }) => {
    try {
      const plat = (options?.platform || selectedPlatform || 'All Platforms') as any;
      const isDry = options?.dryRun !== undefined ? options.dryRun : false;
      await startTask({
        platform: plat,
        taskType: 'job_apply',
        dryRun: isDry,
        userConfirmedRealSubmission: !isDry,
        maxApplications: maxApplications || 50,
        keywords: keywords.length > 0 ? keywords : ['full stack developer', 'react developer', 'software engineer'],
        locations: locations.length > 0 ? locations : ['pune', 'Remote'],
        force: true,
        headless: false,
      });
      showToast(`🚀 Bot started on ${plat} (${isDry ? 'Dry-Run Simulation' : 'Live Mode'})`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to start bot task', 'error');
    }
  };

  // Start task submit
  const handleStartTask = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setValidationError(null);

    if (keywords.length === 0) {
      setValidationError('Please specify at least one job keyword or role title.');
      return;
    }

    if (maxApplications < 1 || maxApplications > 100) {
      setValidationError('Maximum application limit must be between 1 and 100.');
      return;
    }

    if (!dryRun && !confirmLiveSubmission) {
      setValidationError('Live submissions require explicit confirmation.');
      return;
    }

    try {
      await startTask({
        platform: selectedPlatform,
        taskType,
        dryRun,
        userConfirmedRealSubmission: confirmLiveSubmission,
        maxApplications,
        keywords,
        locations: locations.length > 0 ? locations : ['Remote'],
        force,
        headless: false,
      });

      showToast(`Task queued on ${selectedPlatform}`, 'success');
      setIsLaunchModalOpen(false);
      setValidationError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to launch automation task';
      setValidationError(msg);
      showToast(msg, 'error');
    }
  };

  // Platform and task options for the modal
  const platformOptions = [
    { value: 'All Platforms', label: 'All Portals (8 Platforms)' },
    { value: 'Naukri', label: 'Naukri.com' },
    { value: 'Internshala', label: 'Internshala' },
    { value: 'Indeed', label: 'Indeed' },
    { value: 'LinkedIn', label: 'LinkedIn Jobs' },
    { value: 'Foundit', label: 'Foundit (Monster)' },
    { value: 'Wellfound', label: 'Wellfound (AngelList)' },
    { value: 'Glassdoor', label: 'Glassdoor' },
    { value: 'Cutshort', label: 'Cutshort' },
  ];

  const taskTypeOptions = [
    { value: 'job_apply', label: 'Automated Job Applications' },
    { value: 'profile_update', label: 'Candidate Profile Refresh' },
    { value: 'screening_test', label: 'Screening Simulation' },
  ];

  // Clean status indicator
  const renderStatus = (status: string) => {
    const s = (status || '').toLowerCase();
    if (s.includes('submit') || s.includes('applied') || s === 'completed' || s === 'active') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[13px] text-[#166534] font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-[#166534] shrink-0" />
          Submitted
        </span>
      );
    }
    if (s.includes('review') || s === 'pending' || s === 'queued') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[13px] text-[#B45309] font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-[#B45309] shrink-0" />
          Review
        </span>
      );
    }
    if (s.includes('fail') || s.includes('error') || s === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[13px] text-[#B91C1C] font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-[#B91C1C] shrink-0" />
          Failed
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)] font-medium">
        <span className="w-1.5 h-1.5 rounded-full bg-[#6B6B6B] shrink-0" />
        {status}
      </span>
    );
  };

  // Connection action handlers
  const handleOpenPortal = async (platform: string) => {
    try {
      await openPortal(platform);
      showToast(`Opening official portal for ${platform}...`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Failed to open ${platform}`, 'error');
    }
  };

  const openConnectModal = (portal: any) => {
    playRetroSound('click');
    setConnectModalPortal(portal);
    setConnectEmail(portal.account_email || (preferences as any)?.email || '');
    setConnectPassword('');
    setShowModalPassword(false);
    setConnectPermissionGranted(true);
  };

  const handleAuthorizeAndConnect = async (launchBrowser: boolean = false) => {
    if (!connectModalPortal) return;
    const targetId = connectModalPortal.portal_id || connectModalPortal.platform;
    setConnectModalSubmitting(true);
    try {
      await connectPlatform(targetId, {
        account_email: connectEmail.trim() || undefined,
        account_password: connectPassword.trim() || undefined,
        permission_granted: connectPermissionGranted,
        launch_browser: launchBrowser,
      });
      playRetroSound('success');
      showToast(`✓ Credentials saved to .env & connected ${connectModalPortal.display_name || connectModalPortal.platform}!`, 'success');
      setConnectModalPortal(null);
      await refreshConnections();
    } catch (err) {
      playRetroSound('error');
      showToast(err instanceof Error ? err.message : `Failed to connect ${connectModalPortal.platform}`, 'error');
    } finally {
      setConnectModalSubmitting(false);
    }
  };

  const handleConnectAll = async () => {
    try {
      await connectAllPlatforms({
        permission_granted: true,
      });
      showToast('All platforms connected with bot automation permissions', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to connect all platforms', 'error');
    }
  };

  const handleSyncEnv = async () => {
    try {
      await syncFromEnv();
      showToast('Successfully synced platform credentials from .env', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to sync credentials from .env', 'error');
    }
  };

  const handleVerify = async (platform: string) => {
    try {
      const res = await verifyConnection(platform);
      if (res?.status === 'connected') {
        showToast(`Verified session on ${platform}`, 'success');
      } else {
        showToast(`No active session on ${platform}. Please log in first.`, 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Failed to verify ${platform}`, 'error');
    }
  };

  const handleRetry = async (platform: string) => {
    try {
      const res = await retryConnection(platform);
      if (res?.status === 'connected') {
        showToast(`Verified session on ${platform}`, 'success');
      } else {
        showToast(`Retry check: ${res?.message || 'Login still required.'}`, 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Failed to retry verification for ${platform}`, 'error');
    }
  };

  const handleDisconnect = async (platform: string) => {
    try {
      await disconnectPlatform(platform);
      showToast(`Disconnected ${platform}`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Failed to disconnect ${platform}`, 'error');
    }
  };

  const renderConnectionBadge = (status: string) => {
    switch (status) {
      case 'connected':
        return (
          <span className="inline-flex items-center gap-1.5 text-[12px] text-[#166534] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#166534]" />
            Connected
          </span>
        );
      case 'connecting':
        return (
          <span className="inline-flex items-center gap-1.5 text-[12px] text-[#B45309] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#B45309] animate-pulse" />
            Connecting
          </span>
        );
      case 'login_required':
        return (
          <span className="inline-flex items-center gap-1.5 text-[12px] text-[#B45309] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#B45309]" />
            Login Required
          </span>
        );
      case 'verification_required':
        return (
          <span className="inline-flex items-center gap-1.5 text-[12px] text-[#B45309] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#B45309]" />
            Verification Required
          </span>
        );
      case 'unsupported':
        return (
          <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#6B6B6B]" />
            Unsupported
          </span>
        );
      case 'error':
        return (
          <span className="inline-flex items-center gap-1.5 text-[12px] text-[#B91C1C] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#B91C1C]" />
            Error
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#6B6B6B]" />
            Not Connected
          </span>
        );
    }
  };

  const getTaskBannerTitle = () => {
    if (!currentTask) return '';
    const mode = currentTask.dryRun ? 'Dry-run' : 'Live';
    switch (currentTask.status) {
      case 'queued':
        return `Queued: ${currentTask.platform} (${mode}) — Waiting for worker`;
      case 'running':
        return `Running: ${currentTask.platform} (${mode}) — ${currentTask.progressPercent || 0}%`;
      case 'completed':
        return `Completed: ${currentTask.platform} (${mode})`;
      case 'failed':
        return `Failed: ${currentTask.platform} (${mode})`;
      case 'cancelled':
        return `Cancelled: ${currentTask.platform}`;
      default:
        return `${currentTask.status.toUpperCase()}: ${currentTask.platform} (${mode})`;
    }
  };

  return (
    <div className="w-full">
      {/* Top Header */}
      <div className="flex items-center justify-between pb-6 border-b border-[var(--border-color)] mb-6">
        <div>
          <h1 className="text-[20px] font-bold text-[var(--text-primary)] leading-tight">
            Dashboard
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Automation Worker Status: {currentTask?.status?.toUpperCase() || 'IDLE'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              playRetroSound('click');
              setIsLaunchModalOpen(true);
            }}
            aria-label="Launch Task"
          >
            Launch Task
          </Button>
          <button
            type="button"
            onClick={() => {
              playRetroSound('click');
              setIsSetupModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-none bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider retro-shadow transition-all cursor-pointer"
            title="Configure resume, keywords, portal logins and start auto-apply"
          >
            <Sparkles className="w-4 h-4 fill-current" />
            <span>🚀 Start / Launch Bot</span>
          </button>
        </div>
      </div>

      {/* View Switcher Tabs */}
      <div className="flex flex-wrap items-center gap-2 mb-6 border-b border-[var(--border-color)] pb-3 font-mono">
        <button
          type="button"
          onClick={() => {
            playRetroSound('click');
            setActiveMainTab('overview');
          }}
          className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer border ${
            activeMainTab === 'overview'
              ? 'border-emerald-500 text-emerald-400 bg-emerald-950/30'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <LayoutDashboard className="w-3.5 h-3.5 text-emerald-400" />
          <span>Dashboard Overview</span>
        </button>

        <button
          type="button"
          onClick={() => {
            playRetroSound('click');
            setActiveMainTab('training');
          }}
          className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer border ${
            activeMainTab === 'training'
              ? 'border-purple-500 text-purple-300 bg-purple-950/30'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <BrainCircuit className="w-3.5 h-3.5 text-purple-400" />
          <span>Multi-Platform AI Training</span>
          <span className="px-1.5 py-0.2 rounded-none bg-purple-500/20 border border-purple-500/40 text-[10px] text-purple-300">
            8/8 READY
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            playRetroSound('click');
            setActiveMainTab('connections');
          }}
          className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer border ${
            activeMainTab === 'connections'
              ? 'border-sky-500 text-sky-400 bg-sky-950/30'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Globe className="w-3.5 h-3.5 text-sky-400" />
          <span>Portal Connections</span>
        </button>
      </div>

      {activeMainTab === 'training' && (
        <div className="mb-8">
          <MultiPlatformTrainingHub />
        </div>
      )}

      {/* Error Notices */}
      {dashError && (
        <div className="mb-6 p-3 rounded-none border border-[#B91C1C] text-[#B91C1C] text-[13px] bg-[var(--bg-card)] flex items-center justify-between">
          <span>{dashError.trim().startsWith('<') ? 'Backend server is waking up from idle state (502 Bad Gateway). Please wait a few seconds and refresh.' : dashError}</span>
          <button
            onClick={() => window.location.reload()}
            className="ml-4 px-2.5 py-1 text-[12px] font-medium text-[var(--text-primary)] bg-[var(--bg-card-hover)] hover:bg-[var(--bg-card-hover)] rounded-none border-2 border-[var(--border-color)] transition-colors"
          >
            Retry
          </button>
        </div>
      )}
      {taskError && (
        <div className="mb-6 p-3 rounded-none border border-[#B45309] text-[#B45309] text-[13px] bg-[var(--bg-card)]">
          {taskError.trim().startsWith('<') ? 'Automation worker is reconnecting. Please wait a moment.' : taskError}
        </div>
      )}

      {/* Truthful Active Task Banner */}
      {currentTask && currentTask.status !== 'idle' && (
        <div className="mb-6 p-4 rounded-none border-2 border-[var(--border-color)] bg-[var(--bg-card)] flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-medium text-[var(--text-primary)]">
                {getTaskBannerTitle()}
              </span>
              <span className="text-[11px] font-mono text-[var(--text-secondary)] bg-[var(--bg-card-hover)] px-1.5 py-0.5 rounded-none">
                ID: {currentTask.id.slice(0, 8)}
              </span>
            </div>
            <div className="text-[12px] text-[var(--text-secondary)] mt-0.5">
              {currentTask.currentStepMessage || `Progress: ${currentTask.progressPercent || 0}%`}
            </div>
            {currentTask.status === 'failed' && currentTask.errorDetails && (
              <div className="text-[11px] text-[#B91C1C] mt-1">
                Reason: {currentTask.errorDetails}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            {(currentTask.status === 'queued' || currentTask.status === 'running') && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => cancelTask(currentTask.id)}
                disabled={actionLoading}
              >
                Cancel
              </Button>
            )}
            {currentTask.status === 'failed' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => retryTask(currentTask.id)}
                disabled={actionLoading}
              >
                Retry
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Website Connections Section */}
      <div className="border-2 border-[var(--border-color)] rounded-none bg-[var(--bg-card)] p-5 mb-8">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)] mb-4">
          <div>
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Website Connections
            </h2>
            <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
              Candidate-isolated browser sessions for official job portals. Passwords are never stored.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleSyncEnv}
              disabled={actionPlatform === 'all' || connectionsLoading}
              title="Sync credentials and emails from root .env"
            >
              Sync from .env
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleConnectAll}
              disabled={actionPlatform === 'all' || connectionsLoading}
              title="Authorize all configured portals"
            >
              {actionPlatform === 'all' ? 'Authorizing All...' : 'Authorize All Portals'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                playRetroSound('button');
                refreshConnections();
              }}
              disabled={connectionsLoading}
            >
              Refresh
            </Button>
          </div>
        </div>

        {connError && (
          <div className="mb-4 p-2.5 rounded-none border border-[#B91C1C] text-[#B91C1C] text-[12px] bg-[var(--bg-card)]">
            {connError}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {connections.map((conn) => {
            const isConnecting = actionPlatform === (conn.portal_id || conn.platform);
            const isConnected = conn.status === 'connected';
            const canRetry = conn.status === 'error' || conn.status === 'login_required' || conn.status === 'verification_required';
            const targetId = conn.portal_id || conn.platform;

            return (
              <div
                key={targetId}
                className="p-3.5 rounded-none border-2 border-[var(--border-color)] bg-[var(--bg-base)] flex flex-col justify-between hover:border-[var(--border-color)] transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-1.5">
                    <div>
                      <div className="flex items-center gap-1">
                        <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                          {conn.display_name || conn.platform}
                        </span>
                        {conn.website_url && (
                          <a
                            href={conn.website_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-[11px] leading-none"
                            title={`Visit ${conn.display_name || conn.platform}`}
                          >
                            ↗
                          </a>
                        )}
                      </div>
                      <span className="text-[10px] text-[var(--text-secondary)] block mt-0.5">
                        {conn.integration_type === 'official_api'
                          ? 'Official API'
                          : 'Isolated Browser Profile'}
                      </span>
                    </div>
                    {renderConnectionBadge(conn.status)}
                  </div>

                  {/* Capabilities indicators */}
                  <div className="flex flex-wrap gap-1 mt-2">
                    {conn.capabilities?.public_job_discovery && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-none bg-[#F0FDF4] text-[#166534] border border-[#BBF7D0]">
                        Discovery
                      </span>
                    )}
                    {conn.capabilities?.job_detail_navigation && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-none bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
                        Navigation
                      </span>
                    )}
                    {conn.capabilities?.application_form_assistance && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-none bg-[#FAF5FF] text-[#6B21A8] border border-[#E9D5FF]">
                        Assist
                      </span>
                    )}
                    {conn.capabilities?.application_submission && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-none bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]">
                        Apply
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] text-[var(--text-secondary)] mt-2 line-clamp-3">
                    {conn.error_message ||
                      (conn.last_verified
                        ? `Verified at ${new Date(conn.last_verified).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                        : isConnected
                        ? 'Active verified session'
                        : conn.portal_status === 'in_development'
                        ? 'Profile isolation active. Direct apply in development.'
                        : 'Open portal to sign in on official website.')}
                  </p>
                  {conn.account_email && (
                    <span className="text-[10px] font-mono text-[#15803D] bg-[#F0FDF4] px-1.5 py-0.5 rounded-none block mt-1.5 truncate border border-[#DCFCE7]">
                      {conn.account_email}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-2.5 border-t border-[var(--border-color)]">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleOpenPortal(targetId)}
                    disabled={isConnecting}
                  >
                    Open
                  </Button>

                  {!isConnected && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => openConnectModal(conn)}
                      disabled={isConnecting}
                    >
                      {isConnecting ? 'Connecting...' : 'Connect'}
                    </Button>
                  )}

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openConnectModal(conn)}
                    disabled={isConnecting}
                    title="Configure portal account email, password, and automation permissions"
                  >
                    Permissions
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleVerify(targetId)}
                    disabled={isConnecting}
                  >
                    Verify
                  </Button>

                  {canRetry && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleRetry(targetId)}
                      disabled={isConnecting}
                    >
                      Retry
                    </Button>
                  )}

                  {isConnected && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleDisconnect(targetId)}
                      disabled={isConnecting}
                    >
                      Disconnect
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Stats: Single row of 4 plain numbers with 1px vertical dividers */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border-2 border-[var(--border-color)] rounded-none bg-[var(--bg-card)] divide-y sm:divide-y-0 sm:divide-x divide-[#E5E5E5] mb-8">
        <div className="p-4 sm:p-5">
          <div className="text-[12px] text-[var(--text-secondary)]">Total Processed</div>
          <div className="text-[24px] font-bold text-[var(--text-primary)] mt-1">
            {metrics?.totalApplied ?? 0}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-[12px] text-[var(--text-secondary)]">Submitted</div>
          <div className="text-[24px] font-bold text-[#166534] mt-1">
            {metrics?.successful ?? 0}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-[12px] text-[var(--text-secondary)]">Review Required</div>
          <div className="text-[24px] font-bold text-[#B45309] mt-1">
            {metrics?.pendingReview ?? 0}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-[12px] text-[var(--text-secondary)]">Failed</div>
          <div className="text-[24px] font-bold text-[#B91C1C] mt-1">
            {metrics?.failedOrSkipped ?? 0}
          </div>
        </div>
      </div>

      {/* Main Table Section */}
      <div className="space-y-3">
        {/* Filter Bar Above Table */}
        <div className="flex items-center justify-between">
          <span className="text-[14px] font-semibold text-[var(--text-primary)]">
            Applications
          </span>
          <div className="w-48">
            <select
              value={portalFilter}
              onChange={(e) => handlePortalFilterChange(e.target.value)}
              className="h-9 w-full bg-[var(--bg-card)] border-2 border-[var(--border-color)] rounded-none px-3 text-[13px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#166534]"
            >
              <option value="all">All Portals</option>
              <option value="Naukri">Naukri</option>
              <option value="Internshala">Internshala</option>
              <option value="Indeed">Indeed</option>
              <option value="LinkedIn">LinkedIn</option>
            </select>
          </div>
        </div>

        {/* Clean Data Table */}
        <div className="w-full overflow-x-auto border-2 border-[var(--border-color)] rounded-none bg-[var(--bg-card)]">
          <table className="w-full text-left text-[13px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-color)] bg-[var(--bg-base)] sticky top-0">
                <th className="py-2.5 px-4 font-medium text-[12px] text-[var(--text-secondary)]">Role & Company</th>
                <th className="py-2.5 px-4 font-medium text-[12px] text-[var(--text-secondary)]">Portal</th>
                <th className="py-2.5 px-4 font-medium text-[12px] text-[var(--text-secondary)]">Location</th>
                <th className="py-2.5 px-4 font-medium text-[12px] text-[var(--text-secondary)]">Salary</th>
                <th className="py-2.5 px-4 font-medium text-[12px] text-[var(--text-secondary)]">Status</th>
                <th className="py-2.5 px-4 font-medium text-[12px] text-[var(--text-secondary)]">Date</th>
                <th className="py-2.5 px-4 font-medium text-[12px] text-[var(--text-secondary)] text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5]">
              {appsLoading && applications.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[var(--text-secondary)]">
                    Loading applications...
                  </td>
                </tr>
              ) : applications.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[var(--text-secondary)]">
                    No applications found.{' '}
                    <button
                      onClick={() => {
                        playRetroSound('click');
                        setIsSetupModalOpen(true);
                      }}
                      className="text-[#166534] font-medium hover:underline cursor-pointer ml-1"
                    >
                      Start run
                    </button>
                  </td>
                </tr>
              ) : (
                applications.map((app) => (
                  <tr
                    key={app.id}
                    className="hover:bg-[var(--bg-base)] transition-colors duration-150"
                  >
                    <td className="py-3 px-4 font-medium text-[var(--text-primary)]">
                      <div className="font-medium text-[var(--text-primary)]">{app.jobTitle}</div>
                      <div className="text-[12px] text-[var(--text-secondary)]">{app.company}</div>
                    </td>
                    <td className="py-3 px-4 text-[var(--text-secondary)]">
                      <span className="inline-block px-2 py-0.5 rounded text-[11px] font-medium bg-[#F0FDF4] text-[#166534] border border-[#DCFCE7]">
                        {app.platform}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[12px] text-[var(--text-secondary)]">
                      {app.location || '—'}
                    </td>
                    <td className="py-3 px-4 text-[12px] font-mono text-[var(--text-secondary)]">
                      {app.salary || 'Not specified'}
                    </td>
                    <td className="py-3 px-4">
                      {renderStatus(app.status)}
                    </td>
                    <td className="py-3 px-4 text-[12px] text-[var(--text-secondary)]">
                      {app.appliedDate ? new Date(app.appliedDate).toLocaleDateString() : '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {app.url ? (
                        <a
                          href={app.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[12px] text-[#166534] hover:underline font-medium"
                        >
                          View Job
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-[var(--text-muted)] text-[12px]">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Below Table */}
        <div className="flex items-center justify-between pt-3 text-[13px] text-[var(--text-secondary)]">
          <div>
            Showing {applications.length} of {total} applications
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            <span className="px-2">
              Page {page} of {Math.max(1, totalPages)}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      {/* Task Queue Launch Modal */}
      <Modal
        isOpen={isLaunchModalOpen}
        onClose={() => {
          if (!actionLoading) {
            setIsLaunchModalOpen(false);
            setValidationError(null);
          }
        }}
        title="Launch Automation Task (Dry-Run Simulation)"
        maxWidth="lg"
      >
        <form onSubmit={handleStartTask} className="space-y-4">
          {validationError && (
            <div className="p-2.5 rounded-none border border-[#B91C1C] text-[#B91C1C] text-[13px]">
              {validationError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Target Platform"
              options={platformOptions}
              value={selectedPlatform}
              onChange={(e) => setSelectedPlatform(e.target.value as PlatformName | 'All Platforms')}
              disabled={actionLoading}
            />

            <Select
              label="Task Type"
              options={taskTypeOptions}
              value={taskType}
              onChange={(e) => setTaskType(e.target.value as 'job_apply' | 'profile_update' | 'screening_test')}
              disabled={actionLoading}
            />
          </div>

          {/* Job Keywords */}
          <div>
            <label className="block text-[13px] font-medium text-[var(--text-primary)] mb-1.5">
              Target Job Roles / Keywords
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {keywords.map((kw) => (
                <span
                  key={kw}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-none text-[12px] bg-[var(--bg-base)] border-2 border-[var(--border-color)] text-[var(--text-primary)]"
                >
                  {kw}
                  <button
                    type="button"
                    onClick={() => handleRemoveKeyword(kw)}
                    className="hover:text-[#B91C1C] text-[var(--text-secondary)] ml-1"
                    aria-label={`Remove keyword ${kw}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="Type keyword and press Enter (e.g. React Developer)..."
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                onKeyDown={handleAddKeyword}
                disabled={actionLoading}
              />
              <Button
                type="button"
                variant="secondary"
                onClick={handleAddKeyword}
                disabled={!keywordInput.trim() || actionLoading}
              >
                Add
              </Button>
            </div>
          </div>

          {/* Locations */}
          <div>
            <label className="block text-[13px] font-medium text-[var(--text-primary)] mb-1.5">
              Target Locations
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {locations.map((loc) => (
                <span
                  key={loc}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-none text-[12px] bg-[var(--bg-base)] border-2 border-[var(--border-color)] text-[var(--text-primary)]"
                >
                  {loc}
                  <button
                    type="button"
                    onClick={() => handleRemoveLocation(loc)}
                    className="hover:text-[#B91C1C] text-[var(--text-secondary)] ml-1"
                    aria-label={`Remove location ${loc}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="Type location and press Enter (e.g. Remote, Pune)..."
                value={locationInput}
                onChange={(e) => setLocationInput(e.target.value)}
                onKeyDown={handleAddLocation}
                disabled={actionLoading}
              />
              <Button
                type="button"
                variant="secondary"
                onClick={handleAddLocation}
                disabled={!locationInput.trim() || actionLoading}
              >
                Add
              </Button>
            </div>
          </div>

          {/* Application Limit */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Application Limit (Per Cycle)"
              type="number"
              min={1}
              max={100}
              value={maxApplications}
              onChange={(e) => setMaxApplications(parseInt(e.target.value, 10) || 1)}
              disabled={actionLoading}
            />

            <div className="pt-6">
              <label className="flex items-center gap-2 text-[13px] text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={force}
                  onChange={(e) => setForce(e.target.checked)}
                  disabled={actionLoading}
                  className="rounded-none border-[var(--border-color)] text-[#166534] focus:ring-[#166534]"
                />
                <span>Allow Duplicate / Force Enqueue</span>
              </label>
            </div>
          </div>

          {/* Safety Settings: Dry Run Simulation */}
          <div className="p-3 rounded-none border-2 border-[var(--border-color)] bg-[var(--bg-base)] space-y-1">
            <label className="flex items-start gap-2 text-[13px] text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={dryRun}
                onChange={(e) => {
                  const isChecked = e.target.checked;
                  setDryRun(isChecked);
                  if (isChecked) {
                    setConfirmLiveSubmission(false);
                  }
                }}
                disabled={actionLoading}
                className="mt-0.5 rounded-none border-[var(--border-color)] text-[#166534] focus:ring-[#166534]"
              />
              <div>
                <span className="font-medium block">
                  Enable Dry-Run Simulation Mode (Recommended)
                </span>
                <span className="text-[12px] text-[var(--text-secondary)]">
                  Performs searches and form filling without final submission.
                </span>
              </div>
            </label>
          </div>

          {!dryRun && (
            <div className="p-3 rounded-none border border-[#B91C1C] bg-[var(--bg-card)] space-y-1">
              <label className="flex items-start gap-2 text-[13px] text-[#B91C1C] cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmLiveSubmission}
                  onChange={(e) => setConfirmLiveSubmission(e.target.checked)}
                  disabled={actionLoading}
                  className="mt-0.5 rounded-none border-[#B91C1C] text-[#B91C1C]"
                />
                <span className="font-medium">
                  I confirm real portal job submission for this run
                </span>
              </label>
            </div>
          )}

          {/* Modal Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-color)]">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsLaunchModalOpen(false)}
              disabled={actionLoading}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={actionLoading}
            >
              {actionLoading ? 'Starting Bot...' : 'Enqueue Task (POST /api/v1/tasks)'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Platform Connection & Permission Modal */}
      <Modal
        isOpen={!!connectModalPortal}
        onClose={() => setConnectModalPortal(null)}
        title={`Connect ${connectModalPortal?.display_name || connectModalPortal?.platform || 'Platform'} (Direct .env Sync)`}
      >
        <div className="space-y-4 pt-1">
          {/* Direct .env Sync Info Banner */}
          <div className="flex items-center justify-between p-3 rounded-none bg-[#F0FDF4] border border-[#BBF7D0]">
            <div>
              <span className="text-[13px] font-semibold text-[#166534] block">
                {connectModalPortal?.display_name || connectModalPortal?.platform} Official Connection
              </span>
              <span className="text-[11px] text-[#15803D]">
                🔒 Saving directly writes credentials into root .env ({((connectModalPortal?.portal_id || connectModalPortal?.platform || '').toLowerCase().replace(/[^a-z0-9]/g, '')).toUpperCase()}_EMAIL & _PASSWORD).
              </span>
            </div>
            {connectModalPortal?.website_url && (
              <a
                href={connectModalPortal.website_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[12px] text-[#15803D] underline hover:text-[#166534] flex items-center gap-1"
              >
                Visit Site <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          {/* Account Email / Username */}
          <div>
            <label className="block text-[12px] font-bold text-[var(--text-primary)] mb-1">
              Portal Account Email / Username *
            </label>
            <Input
              type="text"
              placeholder="e.g. your-email@example.com or username"
              value={connectEmail}
              onChange={(e) => setConnectEmail(e.target.value)}
              disabled={connectModalSubmitting}
            />
            <span className="text-[11px] text-[var(--text-secondary)] mt-1 block">
              Associated with your {connectModalPortal?.display_name || connectModalPortal?.platform} account.
            </span>
          </div>

          {/* Password with Eye Toggle */}
          <div>
            <label className="block text-[12px] font-bold text-[var(--text-primary)] mb-1">
              Portal Password *
            </label>
            <div className="relative">
              <Input
                type={showModalPassword ? 'text' : 'password'}
                placeholder="Enter password for automated login..."
                value={connectPassword}
                onChange={(e) => setConnectPassword(e.target.value)}
                disabled={connectModalSubmitting}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowModalPassword(!showModalPassword)}
                className="absolute right-3 top-2.5 text-gray-500 hover:text-[var(--text-primary)] cursor-pointer"
                title={showModalPassword ? 'Hide password' : 'Show password'}
              >
                {showModalPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <span className="text-[11px] text-[var(--text-secondary)] mt-1 block">
              Automated login and verification ke liye zaroori hai. Ye data local machine ke .env me safe rehta hai.
            </span>
          </div>

          {/* Explicit User Permission Checkbox */}
          <div className="p-3 rounded-none border border-[var(--border-color)] bg-[var(--bg-base)]">
            <label className="flex items-start gap-2.5 text-[12px] text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={connectPermissionGranted}
                onChange={(e) => setConnectPermissionGranted(e.target.checked)}
                className="mt-0.5 rounded-none border-[var(--border-color)] text-[#166534] focus:ring-[#166534]"
              />
              <div>
                <span className="font-semibold block text-[var(--text-primary)]">
                  Grant Automation Permission
                </span>
                <span className="text-[11px] text-[var(--text-secondary)] leading-relaxed block mt-0.5">
                  I authorize AI-powered-job-applying to discover vacancies and submit applications on my behalf on {connectModalPortal?.display_name || connectModalPortal?.platform}.
                </span>
              </div>
            </label>
          </div>

          {/* Modal Action Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-[var(--border-color)]">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConnectModalPortal(null)}
              disabled={connectModalSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => handleAuthorizeAndConnect(true)}
              disabled={connectModalSubmitting || !connectPermissionGranted}
              title="Launch isolated browser login window"
            >
              🌐 Open Browser Window
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => handleAuthorizeAndConnect(false)}
              disabled={connectModalSubmitting || !connectPermissionGranted}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
            >
              {connectModalSubmitting ? 'Saving to .env & Connecting...' : '💾 Save to .env & Connect'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Universal Bot Setup & Resume Autofill Modal */}
      <BotSetupModal
        isOpen={isSetupModalOpen}
        onClose={() => setIsSetupModalOpen(false)}
        onStartBot={handleStartBotFromSetup}
        showToast={showToast}
      />
    </div>
  );
};
