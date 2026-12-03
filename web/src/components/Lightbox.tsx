import { useEffect } from 'react';
import { createPortal } from 'react-dom';

export function Lightbox({ src, alt, onClose }: { src: string; alt?: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  return createPortal(
    <div className="lightbox" onClick={onClose} role="dialog" aria-modal="true" aria-label="照片大图">
      <button type="button" className="lightbox-close" onClick={onClose} aria-label="关闭">✕</button>
      <img src={src} alt={alt || '采样照片'} onClick={(e) => e.stopPropagation()} />
      {alt && <p className="lightbox-caption">{alt}</p>}
    </div>,
    document.body,
  );
}
