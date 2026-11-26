import { Suspense, lazy, useEffect } from 'react';
import { Nav } from '@/components/Nav';
import { trackPageview } from '@/lib/api';
import { useRoute } from '@/lib/router';

const Home = lazy(() => import('@/pages/Home'));
const Docs = lazy(() => import('@/pages/Docs'));
const Playground = lazy(() => import('@/pages/Playground'));
const Admin = lazy(() => import('@/pages/Admin'));
const Cave = lazy(() => import('@/pages/Cave'));
// development contact sheet; the import is dropped from production builds
const Sheet = import.meta.env.DEV ? lazy(() => import('@/pages/Sheet')) : null;

export default function App() {
  const route = useRoute();
  useEffect(() => {
    // the admin area is not part of the public stats
    if (route.page !== 'admin') trackPageview(route.path === '/' ? '/' : route.path);
    if (route.page !== 'docs') window.scrollTo(0, 0);
  }, [route.page, route.path]);

  const page = route.page === 'docs' ? <Docs section={route.rest} /> : route.page === 'playground' ? <Playground /> : route.page === 'admin' ? <Admin /> : route.page === 'cave' ? <Cave /> : route.page === 'sheet' && Sheet ? <Sheet /> : <Home />;
  return (
    <>
      <Nav page={route.page} />
      <Suspense fallback={<div className="min-h-screen" />}>{page}</Suspense>
    </>
  );
}
