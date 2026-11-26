import { useEffect, useRef } from 'react';
import { mountGem } from 'procedural-gems/dom';

/**
 * A gem as a React component. Size it with className / style on the wrapper.
 *
 *   <GemCanvas species="amethyst" shape="brilliant" style={{ width: 320, height: 320 }} />
 */
export function GemCanvas({ className, style, ...options }) {
  const host = useRef(null);
  const mount = useRef(null);

  // Mount once. mountGem creates and owns its canvas, so React's StrictMode double mount is safe:
  // dispose() removes the canvas and releases the WebGL context.
  useEffect(() => {
    mount.current = mountGem(host.current, options);   // null without WebGL2
    return () => {
      mount.current?.dispose();
      mount.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Forward later prop changes. Only what changed is rebuilt.
  const key = JSON.stringify(options);
  useEffect(() => {
    mount.current?.set(options);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return <div ref={host} className={className} style={style} />;
}
