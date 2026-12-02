import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { motion } from 'framer-motion';
import { FileText } from 'lucide-react';

/** One assistant answer: domain badge, optional relevance score, markdown body, cited sources. */
export default function AiMessage({ content, streaming }) {
  const sources = content.sources || [];
  const hasConfidence = typeof content.confidence === 'number';
  const uniqueDocs = [...new Set(sources.map((s) => s.docName))];

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <span className="domain-badge" style={{ margin: 0 }}>{content.domain} Module</span>
        {hasConfidence && (
          <span title="Average similarity between your question and the passages retrieved from your documents" style={{ fontSize: '0.85rem', color: '#888' }}>
            Source relevance: {Math.round(content.confidence * 100)}%
          </span>
        )}
      </div>

      <div className="markdown-body" style={{ color: '#e2e8f0', fontSize: '15px', lineHeight: '1.6' }}>
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{content.summary || ''}</ReactMarkdown>
        {streaming && <span style={{ opacity: 0.6 }}>▍</span>}
      </div>

      {uniqueDocs.length > 0 && !streaming && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px', alignItems: 'center' }}>
          <span style={{ fontSize: '12px', color: '#888' }}>Sources:</span>
          {uniqueDocs.map((d) => (
            <span key={d} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px', color: '#c4b5fd', background: 'rgba(139,92,246,0.1)', padding: '3px 8px', borderRadius: '6px' }}>
              <FileText size={12} /> {d}
            </span>
          ))}
        </div>
      )}
    </motion.div>
  );
}
