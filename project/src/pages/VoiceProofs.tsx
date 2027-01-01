import { useEffect, useState } from 'react';
import { supabase, type VoiceProofProjectOption, type VoiceProofEmployeeOption } from '@/lib/supabase';
import { useI18n } from '@/i18n';
import VoiceProofLog from '@/components/projects/VoiceProofLog';

export default function VoiceProofs() {
  const { t } = useI18n();
  const [projects, setProjects] = useState<VoiceProofProjectOption[]>([]);
  const [employees, setEmployees] = useState<VoiceProofEmployeeOption[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const [projectResult, employeeResult] = await Promise.all([
        supabase.from('projects').select('id, name').order('name'),
        supabase.from('employees').select('id, name').order('name'),
      ]);
      if (!active) return;
      if (projectResult.error || employeeResult.error) {
        setError(t('vp.errOptions'));
      } else {
        setProjects((projectResult.data ?? []) as VoiceProofProjectOption[]);
        setEmployees((employeeResult.data ?? []) as VoiceProofEmployeeOption[]);
      }
      setReady(true);
    })();
    return () => { active = false; };
  }, [t]);

  return (
    <div className="space-y-5">
      {error && <p className="text-sm text-red-400">{error}</p>}
      {ready ? (
        <VoiceProofLog
          standalone
          projects={projects}
          employees={employees}
          showProjectPicker
          showEmployeePicker
          showSubjectFilter
        />
      ) : (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
        </div>
      )}
    </div>
  );
}
