export function localBackendProxy(target) {
  const routes = [
    '^/api(?:/|$)', '^/static(?:/|$)', '^/control/?(?:\\?|$)',
    '^/(?:camera-overlay|camera-feed|capture|squat-popup|popup-events|squat-progress|squat-complete)/?(?:\\?|$)',
    '^/overlay(?:-state|-events|-refresh|-key|-magenta-key)?/?(?:\\?|$)',
  ];
  return {
    '^/api/camera-feed(?:\\?|$)': {target, changeOrigin:false},
    ...Object.fromEntries(routes.map(route => [route, {target, changeOrigin:true}])),
  };
}
