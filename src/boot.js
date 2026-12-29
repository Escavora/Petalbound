import '@fontsource/cormorant-garamond/latin-400-italic.css';

// The 3D story, or still pictures of it where WebGL cannot run.
import('./main.js').catch(async error => {
  console.error(error);
  const { showStills } = await import('./stills.js');
  showStills();
});
