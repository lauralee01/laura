'use client';

import { LogOutButton } from '@/features/auth/LogOutButton';
import { SidePanel } from '@/components/ui/SidePanel';
import { SuccessToast } from '@/components/ui/SuccessToast';
import { SettingsForm } from './SettingsForm';
import { useSettingsPanel } from './useSettingsPanel';

type Props = {
  open: boolean;
  onClose: () => void;
  accountReady: boolean;
};

export function SettingsPanel({ open, onClose, accountReady }: Props) {
  const {
    prefs,
    tone,
    setTone,
    location,
    setLocation,
    timeZone,
    setTimeZone,
    meetingMinutes,
    setMeetingMinutes,
    loading,
    saving,
    error,
    savedFlash,
    clearSavedFlash,
    save,
  } = useSettingsPanel(open, accountReady);

  if (!open) {
    return null;
  }

  return (
    <SidePanel
      titleId="settings-panel-title"
      title="Settings"
      subtitle="Your defaults for Laura"
      onClose={onClose}
      loading={loading && !prefs}
      error={error}
      overlays={
        savedFlash ? (
          <SuccessToast
            message="Settings saved."
            onDismiss={clearSavedFlash}
            zClassName="z-[70]"
          />
        ) : null
      }
      footer={
        <footer className="shrink-0 border-t border-border-subtle px-4 py-3">
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => void save()}
            className="w-full cursor-pointer rounded-[var(--radius-md)] bg-accent px-3 py-2.5 text-sm font-medium text-surface-elevated transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save settings'}
          </button>
          <div className="mt-3 flex justify-center">
            <LogOutButton className="cursor-pointer text-xs font-medium text-ink-muted underline-offset-2 transition hover:text-ink hover:underline" />
          </div>
        </footer>
      }
    >
      <SettingsForm
        tone={tone}
        location={location}
        timeZone={timeZone}
        meetingMinutes={meetingMinutes}
        disabled={saving}
        onToneChange={setTone}
        onLocationChange={setLocation}
        onTimeZoneChange={setTimeZone}
        onMeetingMinutesChange={setMeetingMinutes}
      />
    </SidePanel>
  );
}
