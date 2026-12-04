import { useState, useEffect, useCallback, useRef } from 'react';
import type { Resume } from '../types';
import {
  listResumesApi,
  uploadResumeApi,
  setDefaultResumeApi,
  deleteResumeApi,
  getResumeDownloadUrlApi,
  type BackendResumeItem,
  type BackendResumeUploadResponse,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function mapBackendToResume(b: BackendResumeItem): Resume {
  return {
    id: b.id,
    userId: b.user_id,
    fileName: b.file_name,
    fileSizeBytes: b.file_size,
    uploadedAt: b.created_at,
    isDefault: b.is_default,
    fileType: b.mime_type,
    ocrNeeded: b.ocr_needed,
  };
}

let cachedResumesByUserId: Record<string, Resume[]> = {};

export function clearCachedResumes() {
  cachedResumesByUserId = {};
}

export function useResumes() {
  const { session, getToken } = useAuth();
  const userId = session?.user?.id || '';
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [resumes, setResumes] = useState<Resume[]>(() => (userId && cachedResumesByUserId[userId]) || []);
  const [loading, setLoading] = useState<boolean>(() => !Boolean(userId && cachedResumesByUserId[userId]));
  const [error, setError] = useState<string | null>(null);

  const getActiveToken = useCallback(async (): Promise<string | null> => {
    return (await getTokenRef.current?.()) || session?.token || null;
  }, [session?.token]);

  const fetchResumes = useCallback(async () => {
    const activeToken = await getActiveToken();
    if (!activeToken || !userId) {
      setResumes([]);
      setLoading(false);
      return;
    }

    try {
      if (!cachedResumesByUserId[userId]) {
        setLoading(true);
      }
      setError(null);
      const data = await listResumesApi(activeToken);
      const mapped = (data.resumes || []).map(mapBackendToResume);
      cachedResumesByUserId[userId] = mapped;
      setResumes(mapped);
    } catch (err) {
      if (isSupabaseConfigured && UUID_REGEX.test(userId)) {
        try {
          const { data: sbRows, error: sbErr } = await supabase
            .from('resumes')
            .select('id, user_id, file_name, file_size, mime_type, is_default, created_at, ocr_needed')
            .eq('user_id', userId)
            .order('created_at', { ascending: false });

          if (!sbErr && sbRows) {
            const mapped = sbRows.map((r) => ({
              id: String(r.id),
              userId: String(r.user_id),
              fileName: String(r.file_name),
              fileSizeBytes: Number(r.file_size),
              uploadedAt: String(r.created_at),
              isDefault: Boolean(r.is_default),
              fileType: String(r.mime_type || 'application/pdf'),
              ocrNeeded: Boolean(r.ocr_needed),
            }));
            cachedResumesByUserId[userId] = mapped;
            setResumes(mapped);
            setError(null);
            return;
          }
        } catch {
          // Fall through to error state
        }
      }
      setError(err instanceof Error ? err.message : 'Failed to fetch candidate resumes');
      if (!cachedResumesByUserId[userId]) {
        setResumes([]);
      }
    } finally {
      setLoading(false);
    }
  }, [getActiveToken, userId]);

  const uploadResume = async (file: File, isDefault = true): Promise<BackendResumeUploadResponse> => {
    const activeToken = await getActiveToken();
    if (!activeToken) {
      throw new Error('Candidate is not authenticated.');
    }

    try {
      setError(null);
      const uploadRes = await uploadResumeApi(activeToken, file, isDefault);
      const mapped = mapBackendToResume(uploadRes.resume);

      setResumes((prev) => {
        const updated = isDefault ? prev.map((r) => ({ ...r, isDefault: false })) : [...prev];
        const nextList = [mapped, ...updated];
        if (userId) {
          cachedResumesByUserId[userId] = nextList;
        }
        return nextList;
      });

      return uploadRes;
    } catch (err) {
      if (isSupabaseConfigured && UUID_REGEX.test(userId)) {
        try {
          const resumeId = crypto.randomUUID();
          const lower = file.name.toLowerCase();
          const ext = lower.endsWith('.docx') ? '.docx' : lower.endsWith('.doc') ? '.doc' : '.pdf';
          const mime =
            file.type ||
            (ext === '.docx'
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : 'application/pdf');
          const storagePath = `${userId}/${resumeId}${ext}`;

          const { error: uploadErr } = await supabase.storage
            .from('resumes')
            .upload(storagePath, file, { contentType: mime, upsert: true });
          if (uploadErr) throw uploadErr;

          if (isDefault) {
            await supabase.from('resumes').update({ is_default: false }).eq('user_id', userId);
          }

          const nowIso = new Date().toISOString();
          const { error: insertErr } = await supabase.from('resumes').insert({
            id: resumeId,
            user_id: userId,
            file_name: file.name,
            storage_path: storagePath,
            file_size: file.size,
            mime_type: mime,
            is_default: isDefault,
            ocr_needed: false,
            created_at: nowIso,
            updated_at: nowIso,
          });
          if (insertErr) throw insertErr;

          const fallbackRes: BackendResumeUploadResponse = {
            resume: {
              id: resumeId,
              user_id: userId,
              file_name: file.name,
              file_size: file.size,
              mime_type: mime,
              is_default: isDefault,
              created_at: nowIso,
              ocr_needed: false,
            },
            parsed_profile: {},
            ocr_needed: false,
            message: 'Resume uploaded directly to Supabase.',
            extracted_skills_count: 0,
          };

          const mapped = mapBackendToResume(fallbackRes.resume);
          setResumes((prev) => {
            const updated = isDefault ? prev.map((r) => ({ ...r, isDefault: false })) : [...prev];
            const nextList = [mapped, ...updated];
            cachedResumesByUserId[userId] = nextList;
            return nextList;
          });
          return fallbackRes;
        } catch (sbErr) {
          console.warn('Direct Supabase resume upload fallback failed:', sbErr);
        }
      }
      const msg = err instanceof Error ? err.message : 'Resume upload failed';
      setError(msg);
      throw new Error(msg);
    }
  };

  const setDefaultResume = async (id: string) => {
    const activeToken = await getActiveToken();
    if (!activeToken) throw new Error('Candidate is not authenticated.');

    try {
      setError(null);
      await setDefaultResumeApi(activeToken, id);
      setResumes((prev) => {
        const nextList = prev.map((r) => ({
          ...r,
          isDefault: r.id === id,
        }));
        if (userId) {
          cachedResumesByUserId[userId] = nextList;
        }
        return nextList;
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to set default resume';
      setError(msg);
      throw new Error(msg);
    }
  };

  const deleteResume = async (id: string) => {
    const activeToken = await getActiveToken();
    if (!activeToken) throw new Error('Candidate is not authenticated.');

    try {
      setError(null);
      await deleteResumeApi(activeToken, id);
      setResumes((prev) => {
        const nextList = prev.filter((r) => r.id !== id);
        if (userId) {
          cachedResumesByUserId[userId] = nextList;
        }
        return nextList;
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete resume';
      setError(msg);
      throw new Error(msg);
    }
  };

  const getDownloadUrl = async (id: string): Promise<string> => {
    const activeToken = await getActiveToken();
    if (!activeToken) throw new Error('Candidate is not authenticated.');
    const res = await getResumeDownloadUrlApi(activeToken, id);
    return res.download_url;
  };

  useEffect(() => {
    if (!userId) {
      setResumes([]);
      setLoading(false);
      return;
    }
    setResumes(cachedResumesByUserId[userId] || []);
    fetchResumes();
  }, [userId, fetchResumes]);

  const defaultResume = resumes.find((r) => r.isDefault) || (resumes.length > 0 ? resumes[0] : null);

  return {
    resumes,
    defaultResume,
    loading,
    error,
    refreshResumes: fetchResumes,
    uploadResume,
    setDefaultResume,
    deleteResume,
    getDownloadUrl,
  };
}
