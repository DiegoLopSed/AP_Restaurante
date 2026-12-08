import { createContext, useContext, useEffect, useState } from 'react';
import { loadContent } from '../data/contentApi';

const ContentContext = createContext(null);

export function ContentProvider({ children }) {
  const [content, setContent] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const data = await loadContent();
        if (!cancelled) setContent(data);
      } catch (e) {
        if (!cancelled) setError(e?.message || 'No se pudo cargar el contenido');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <ContentContext.Provider value={{ content, loading, error }}>
      {children}
    </ContentContext.Provider>
  );
}

export function useContent() {
  const ctx = useContext(ContentContext);
  if (!ctx) {
    throw new Error('useContent debe usarse dentro de ContentProvider');
  }
  return ctx;
}
