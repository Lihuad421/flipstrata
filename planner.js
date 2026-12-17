import { powerSketch } from './planning.js';
self.onmessage = ({ data }) => {
  try {
    const curve = powerSketch(data.design, data.noise, 240, (done, total) =>
      self.postMessage({ done, total }),
    );
    self.postMessage({ curve });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
