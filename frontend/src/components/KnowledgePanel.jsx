import { useEffect, useRef, useState } from 'react';
import { FileText, Trash2, Upload } from 'lucide-react';
import api, { errorMessage } from '../api';

/** Sidebar section: upload PDF/TXT/MD files that OmniSolve can search (RAG) when answering. */
export default function KnowledgePanel() {
  const [docs, setDocs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  const load = async () => {
    try {
      const res = await api.get('/api/docs');
      setDocs(res.data.data);
    } catch { /* sidebar should never crash the app */ }
  };

  useEffect(() => {
    let active = true;
    api.get('/api/docs').then((res) => { if (active) setDocs(res.data.data); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const onPick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      await api.post('/api/docs', form);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Upload failed.'));
    }
    setBusy(false);
  };

  const remove = async (id) => {
    try {
      await api.delete(`/api/docs/${id}`);
      setDocs((d) => d.filter((x) => x._id !== id));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="sidebar-section-gpt" style={{ marginTop: '16px' }}>
      <div className="section-title-gpt" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <span>My Documents</span>
        <button
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          title="Upload a PDF, TXT or MD file (max 5 MB)"
          style={{ background: 'transparent', border: 'none', color: '#c4b5fd', cursor: busy ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px' }}
        >
          <Upload size={14} /> {busy ? 'Indexing…' : 'Add'}
        </button>
        <input ref={inputRef} type="file" accept=".pdf,.txt,.md" style={{ display: 'none' }} onChange={onPick} />
      </div>

      {error && <div style={{ color: '#f87171', fontSize: '12px', padding: '0 12px 8px' }}>{error}</div>}

      {docs.length === 0 ? (
        <div style={{ color: '#888', fontSize: '12px', padding: '0 12px' }}>Add notes or PDFs and answers will use them as sources.</div>
      ) : (
        docs.map((d) => (
          <div key={d._id} className="nav-item-gpt" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileText size={14} style={{ flexShrink: 0, opacity: 0.6 }} />
            <span style={{ flex: 1, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', fontSize: '13px' }} title={`${d.chunkCount} passages indexed`}>{d.name}</span>
            <Trash2 size={14} style={{ cursor: 'pointer', opacity: 0.6 }} onClick={() => remove(d._id)} />
          </div>
        ))
      )}
    </div>
  );
}
