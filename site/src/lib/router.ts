// Hash routing: works on any static host with no rewrite rules.
import { useEffect, useState } from 'react';

export interface Route {
  /** First path segment: '', 'docs', 'playground', 'admin'. */
  page: string;
  /** The rest, e.g. the docs section id. */
  rest: string;
  path: string;
}

function read(): Route {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [path] = raw.split('?');
  const [page = '', ...rest] = path.split('/').filter(Boolean);
  return { page, rest: rest.join('/'), path: '/' + path };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const href = (path: string): string => '#' + (path.startsWith('/') ? path : '/' + path);

export function navigate(path: string): void {
  window.location.hash = path.startsWith('/') ? path : '/' + path;
}
