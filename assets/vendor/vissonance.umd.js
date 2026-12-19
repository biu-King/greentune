(function webpackUniversalModuleDefinition(root, factory) {
	if(typeof exports === 'object' && typeof module === 'object')
		module.exports = factory(require("three"));
	else if(typeof define === 'function' && define.amd)
		define(["three"], factory);
	else if(typeof exports === 'object')
		exports["Vissonance"] = factory(require("three"));
	else
		root["Vissonance"] = factory(root["THREE"]);
})(this, (__WEBPACK_EXTERNAL_MODULE__818__) => {
return /******/ (() => { // webpackBootstrap
/******/ 	"use strict";
/******/ 	var __webpack_modules__ = ({

/***/ 818:
/***/ ((module) => {

module.exports = __WEBPACK_EXTERNAL_MODULE__818__;

/***/ })

/******/ 	});
/************************************************************************/
/******/ 	// The module cache
/******/ 	var __webpack_module_cache__ = {};
/******/ 	
/******/ 	// The require function
/******/ 	function __webpack_require__(moduleId) {
/******/ 		// Check if module is in cache
/******/ 		var cachedModule = __webpack_module_cache__[moduleId];
/******/ 		if (cachedModule !== undefined) {
/******/ 			return cachedModule.exports;
/******/ 		}
/******/ 		// Create a new module (and put it into the cache)
/******/ 		var module = __webpack_module_cache__[moduleId] = {
/******/ 			// no module.id needed
/******/ 			// no module.loaded needed
/******/ 			exports: {}
/******/ 		};
/******/ 	
/******/ 		// Execute the module function
/******/ 		__webpack_modules__[moduleId](module, module.exports, __webpack_require__);
/******/ 	
/******/ 		// Return the exports of the module
/******/ 		return module.exports;
/******/ 	}
/******/ 	
/************************************************************************/
/******/ 	/* webpack/runtime/define property getters */
/******/ 	(() => {
/******/ 		// define getter functions for harmony exports
/******/ 		__webpack_require__.d = (exports, definition) => {
/******/ 			for(var key in definition) {
/******/ 				if(__webpack_require__.o(definition, key) && !__webpack_require__.o(exports, key)) {
/******/ 					Object.defineProperty(exports, key, { enumerable: true, get: definition[key] });
/******/ 				}
/******/ 			}
/******/ 		};
/******/ 	})();
/******/ 	
/******/ 	/* webpack/runtime/hasOwnProperty shorthand */
/******/ 	(() => {
/******/ 		__webpack_require__.o = (obj, prop) => (Object.prototype.hasOwnProperty.call(obj, prop))
/******/ 	})();
/******/ 	
/******/ 	/* webpack/runtime/make namespace object */
/******/ 	(() => {
/******/ 		// define __esModule on exports
/******/ 		__webpack_require__.r = (exports) => {
/******/ 			if(typeof Symbol !== 'undefined' && Symbol.toStringTag) {
/******/ 				Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
/******/ 			}
/******/ 			Object.defineProperty(exports, '__esModule', { value: true });
/******/ 		};
/******/ 	})();
/******/ 	
/************************************************************************/
var __webpack_exports__ = {};
// ESM COMPAT FLAG
__webpack_require__.r(__webpack_exports__);

// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  "default": () => (/* binding */ lib),
  presets: () => (/* reexport */ presets_namespaceObject)
});

// NAMESPACE OBJECT: ./presets/index.js
var presets_namespaceObject = {};
__webpack_require__.r(presets_namespaceObject);
__webpack_require__.d(presets_namespaceObject, {
  barred: () => (barred),
  "default": () => (presets),
  fracture: () => (fracture),
  getPresets: () => (getPresets),
  hillfog: () => (hillfog),
  iris: () => (iris),
  silk: () => (silk),
  siphon: () => (siphon),
  tricentric: () => (tricentric)
});

;// ./lib/audio-analyser.js
class AudioAnalyser {
  constructor(audioContext) {
    this.audioCtx = audioContext;
    this.analyser = null;
    this.gainNode = null;
    this.source = null;
    this.audioNode = null;
    this.init();
  }
  init() {
    this.analyser = this.audioCtx.createAnalyser();
    this.gainNode = this.audioCtx.createGain();
    this.gainNode.gain.value = 0.2;

    // Connect gain to destination
    this.gainNode.connect(this.audioCtx.destination);
  }
  connect(audioNode) {
    // Disconnect previous audio node if exists
    if (this.audioNode) {
      this.audioNode.disconnect(this.analyser);
      this.audioNode.disconnect(this.gainNode);
    }
    this.audioNode = audioNode;

    // Connect the audio node to analyser and gain
    this.audioNode.connect(this.analyser);
    this.audioNode.connect(this.gainNode);
  }

  // Method to create audio from buffer (for backward compatibility)
  makeAudio(data) {
    if (this.source) {
      this.source.stop(0);
    }
    this.source = this.audioCtx.createBufferSource();
    if (this.audioCtx.decodeAudioData) {
      this.audioCtx.decodeAudioData(data, buffer => {
        this.source.buffer = buffer;
        this.playAudio();
      });
    } else {
      this.source.buffer = this.audioCtx.createBuffer(data, false);
      this.playAudio();
    }
  }
  playAudio() {
    this.source.connect(this.analyser);
    this.source.connect(this.gainNode);
    this.source.start(0);
  }
  setGain(value) {
    if (this.gainNode) {
      this.gainNode.gain.value = value;
    }
  }
  destroy() {
    if (this.source) {
      this.source.stop(0);
      this.source.disconnect();
    }
    if (this.audioNode) {
      this.audioNode.disconnect();
    }
    if (this.analyser) {
      this.analyser.disconnect();
    }
    if (this.gainNode) {
      this.gainNode.disconnect();
    }
  }
}
/* harmony default export */ const audio_analyser = (AudioAnalyser);
// EXTERNAL MODULE: external {"commonjs":"three","commonjs2":"three","amd":"three","root":"THREE"}
var external_commonjs_three_commonjs2_three_amd_three_root_THREE_ = __webpack_require__(818);
;// ./lib/view.js

class View {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.options = options;
    this.scene = null;
    this.renderer = null;
    this.camera = null;
    this.renderVisualization = null;
    this.init();
  }
  init() {
    // Create scene
    this.scene = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Scene();

    // Create camera (default to orthographic)
    this.useOrthographicCamera();

    // Create renderer with provided canvas
    this.renderer = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.WebGLRenderer({
      canvas: this.canvas,
      alpha: true,
      preserveDrawingBuffer: true
    });
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    this.setSize(this.options.width, this.options.height);

    // Set up resize handler if in browser environment
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.onWindowResize.bind(this), false);
    }
  }
  usePerspectiveCamera() {
    const aspect = this.options.width / this.options.height;
    this.camera = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.PerspectiveCamera(70, aspect, 0.01, 2000);
    this.camera.position.y = 150;
    this.camera.position.z = 500;
  }
  useOrthographicCamera() {
    const halfWidth = this.options.width / 2;
    const halfHeight = this.options.height / 2;
    this.camera = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 1, 1000);
    this.camera.position.y = 150;
    this.camera.position.z = 500;
  }
  setSize(width, height) {
    this.options.width = width;
    this.options.height = height;
    if (this.renderer) {
      this.renderer.setSize(width, height);
    }
    if (this.camera) {
      if (this.camera.isPerspectiveCamera) {
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
      } else if (this.camera.isOrthographicCamera) {
        const halfWidth = width / 2;
        const halfHeight = height / 2;
        this.camera.left = -halfWidth;
        this.camera.right = halfWidth;
        this.camera.top = halfHeight;
        this.camera.bottom = -halfHeight;
        this.camera.updateProjectionMatrix();
      }
    }
  }
  onWindowResize() {
    // Only auto-resize if canvas is full window
    if (this.canvas.width === window.innerWidth && this.canvas.height === window.innerHeight) {
      this.setSize(window.innerWidth, window.innerHeight);
    }
  }
  setRenderFunction(renderFunction) {
    this.renderVisualization = renderFunction;
  }
  render() {
    if (this.renderVisualization) {
      this.renderVisualization();
    }
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }
  destroy() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.onWindowResize.bind(this));
    }
    if (this.renderer) {
      this.renderer.dispose();
    }
    if (this.scene) {
      // Clean up scene objects
      while (this.scene.children.length > 0) {
        const child = this.scene.children[0];
        this.scene.remove(child);
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) {
            child.material.forEach(material => material.dispose());
          } else {
            child.material.dispose();
          }
        }
      }
    }
  }
}
/* harmony default export */ const view = (View);
;// ./lib/vissonance.js


class Vissonance {
  constructor(audioContext, canvas, options = {}) {
    this.audioContext = audioContext;
    this.canvas = canvas;
    this.options = {
      width: options.width || canvas.width || 800,
      height: options.height || canvas.height || 600,
      ...options
    };
    this.audioAnalyser = null;
    this.view = null;
    this.currentPreset = null;
    this.animationId = null;
    this.isInitialized = false;
    this.init();
  }
  init() {
    // Initialize audio analyser
    this.audioAnalyser = new audio_analyser(this.audioContext);

    // Initialize view with canvas
    this.view = new view(this.canvas, this.options);
    this.isInitialized = true;
    this.startRenderLoop();
  }
  connectAudio(audioNode) {
    if (!this.isInitialized) {
      throw new Error('Vissonance not initialized');
    }
    this.audioAnalyser.connect(audioNode);
  }
  loadPreset(preset, _blendTime = 0.0) {
    if (!this.isInitialized) {
      throw new Error('Vissonance not initialized');
    }

    // Destroy current preset if exists
    if (this.currentPreset && this.currentPreset.destroy) {
      this.currentPreset.destroy();
    }

    // Create new preset instance
    this.currentPreset = new preset.class();
    this.currentPreset.init(this.audioAnalyser, this.view);
    this.currentPreset.make();

    // Set render function
    this.view.setRenderFunction(this.currentPreset.render.bind(this.currentPreset));
  }
  setRendererSize(width, height) {
    if (!this.isInitialized) {
      throw new Error('Vissonance not initialized');
    }
    this.options.width = width;
    this.options.height = height;
    this.view.setSize(width, height);
  }
  render() {
    if (!this.isInitialized) {
      return;
    }
    this.view.render();
  }
  startRenderLoop() {
    const animate = () => {
      this.animationId = requestAnimationFrame(animate);
      this.render();
    };
    animate();
  }
  stopRenderLoop() {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
  }
  destroy() {
    this.stopRenderLoop();
    if (this.currentPreset && this.currentPreset.destroy) {
      this.currentPreset.destroy();
    }
    if (this.view) {
      this.view.destroy();
    }
    if (this.audioAnalyser) {
      this.audioAnalyser.destroy();
    }
    this.isInitialized = false;
  }
}

// Static method to create visualizer (similar to Butterchurn API)
Vissonance.createVisualizer = function (audioContext, canvas, options) {
  return new Vissonance(audioContext, canvas, options);
};
/* harmony default export */ const vissonance = (Vissonance);
;// ./lib/spectrum.js
class Spectrum {
  constructor() {
    this.spectrumDimensionScalar = 4.5;
    this.spectrumMaxExponent = 5;
    this.spectrumMinExponent = 3;
    this.spectrumExponentScale = 2;
    this.spectrumHeight = 255;
  }
  getVisualBins(dataArray, numElements, spectrumStart, spectrumEnd) {
    const spectrumBarCount = numElements;
    const samplePoints = [];
    const newArray = [];
    let lastSpot = 0;

    // Calculate sample points
    for (let i = 0; i < spectrumBarCount; i++) {
      let bin = Math.round(this.spectrumEase(i / spectrumBarCount) * (spectrumEnd - spectrumStart) + spectrumStart);
      if (bin <= lastSpot) {
        bin = lastSpot + 1;
      }
      lastSpot = bin;
      samplePoints[i] = bin;
    }

    // Find maximum sample points
    const maxSamplePoints = [];
    for (let i = 0; i < spectrumBarCount; i++) {
      const curSpot = samplePoints[i];
      let nextSpot = samplePoints[i + 1];
      if (nextSpot == null) {
        nextSpot = spectrumEnd;
      }
      let curMax = dataArray[curSpot];
      let maxSpot = curSpot;
      const dif = nextSpot - curSpot;
      for (let j = 1; j < dif; j++) {
        const newSpot = curSpot + j;
        if (dataArray[newSpot] > curMax) {
          curMax = dataArray[newSpot];
          maxSpot = newSpot;
        }
      }
      maxSamplePoints[i] = maxSpot;
    }

    // Calculate averaged values
    for (let i = 0; i < spectrumBarCount; i++) {
      const nextMaxSpot = maxSamplePoints[i];
      let lastMaxSpot = maxSamplePoints[i - 1];
      if (lastMaxSpot == null) {
        lastMaxSpot = spectrumStart;
      }
      const lastMax = dataArray[lastMaxSpot];
      const nextMax = dataArray[nextMaxSpot];
      newArray[i] = (lastMax + nextMax) / 2;
      if (isNaN(newArray[i])) {
        newArray[i] = 0;
      }
    }
    return this.exponentialTransform(newArray);
  }
  exponentialTransform(array) {
    const newArr = [];
    for (let i = 0; i < array.length; i++) {
      const exp = this.spectrumMaxExponent + (this.spectrumMinExponent - this.spectrumMaxExponent) * (i / array.length);
      newArr[i] = Math.max(Math.pow(array[i] / this.spectrumHeight, exp) * this.spectrumHeight, 1);
    }
    return newArr;
  }
  spectrumEase(v) {
    return Math.pow(v, 2.55);
  }
}
/* harmony default export */ const spectrum = (Spectrum);
;// ./presets/iris.js


class Iris {
  constructor() {
    this.name = 'Iris';
    this.group = null;
    this.analyser = null;
    this.view = null;
    this.scene = null;
    this.spectrum = null;
    this.bufferLength = 0;
    this.dataArray = null;
    this.visualArray = null;
    this.fsize = 4096;
    this.numBars = 128;
    this.vertexShader = ['varying vec4 pos;', 'void main() {', '  pos = modelViewMatrix * vec4( position, 1.0 );', '  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );', '}'].join('\n');
    this.fragmentShader = ['uniform vec3 col;', 'varying vec4 pos;', 'void main() {', '  gl_FragColor = vec4( -pos.z/180.0 * col.r, -pos.z/180.0 * col.g, -pos.z/180.0 * col.b, 1.0 );', '}'].join('\n');
  }
  init(audioAnalyser, view) {
    this.analyser = audioAnalyser.analyser;
    this.view = view;
    this.scene = view.scene;
  }
  make() {
    this.group = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Object3D();
    this.spectrum = new spectrum();
    this.analyser.fftSize = this.fsize;
    this.bufferLength = this.analyser.frequencyBinCount;
    this.dataArray = new Uint8Array(this.bufferLength);
    this.view.usePerspectiveCamera();
    this.view.camera.position.y = 0;
    this.view.camera.position.z = 250;
    for (let i = 0; i < this.numBars / 2; i++) {
      const uniforms = {
        col: {
          type: 'c',
          value: new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color('hsl(240, 100%, 50%)')
        }
      };
      const material = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.ShaderMaterial({
        uniforms: uniforms,
        vertexShader: this.vertexShader,
        fragmentShader: this.fragmentShader
      });

      // First plane
      let geometry = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.PlaneGeometry(3, 500, 1);
      geometry.rotateX(Math.PI / 1.8);
      geometry.applyMatrix4(new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Matrix4().makeTranslation(0, 60, 0));
      let plane = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Mesh(geometry, material);
      plane.rotation.z = i * (Math.PI * 2 / this.numBars) + Math.PI / this.numBars;
      this.group.add(plane);

      // Second plane (mirrored)
      geometry = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.PlaneGeometry(3, 500, 1);
      geometry.rotateX(Math.PI / 1.8);
      geometry.applyMatrix4(new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Matrix4().makeTranslation(0, 60, 0));
      plane = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Mesh(geometry, material);
      plane.rotation.z = -i * (Math.PI * 2 / this.numBars) - Math.PI / this.numBars;
      this.group.add(plane);
    }
    this.scene.add(this.group);
  }
  destroy() {
    if (this.scene && this.group) {
      this.scene.remove(this.group);
    }
  }
  render() {
    if (!this.analyser || !this.group) return;
    this.analyser.getByteFrequencyData(this.dataArray);
    const loudness = this.getLoudness(this.dataArray);
    this.visualArray = this.spectrum.getVisualBins(this.dataArray, this.numBars, 4, 1300);
    for (let i = 0; i < this.visualArray.length / 2; i++) {
      this.setUniformColor(i * 2, loudness);
      const heightValue = this.visualArray[i] / 2 + (65 + loudness / 1.5);

      // Update first plane
      this.group.children[i * 2].geometry.attributes.position.array[7] = heightValue;
      this.group.children[i * 2].geometry.attributes.position.array[10] = heightValue;
      this.group.children[i * 2].geometry.attributes.position.needsUpdate = true;

      // Update second plane
      this.group.children[i * 2 + 1].geometry.attributes.position.array[7] = heightValue;
      this.group.children[i * 2 + 1].geometry.attributes.position.array[10] = heightValue;
      this.group.children[i * 2 + 1].geometry.attributes.position.needsUpdate = true;
    }
  }
  setUniformColor(groupIndex, loudness) {
    const h = this.modn(250 - loudness * 2.2, 360);
    this.group.children[groupIndex].material.uniforms.col.value = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color(`hsl(${h}, 100%, 50%)`);
  }
  getLoudness(arr) {
    let sum = 0;
    for (let i = 0; i < arr.length; i++) {
      sum += arr[i];
    }
    return sum / arr.length;
  }
  modn(n, m) {
    return (n % m + m) % m;
  }
}
/* harmony default export */ const iris = ({
  name: 'Iris',
  description: 'Radial bars that pulse and change color with the music',
  class: Iris
});
;// ./presets/barred.js


class Barred {
  constructor() {
    this.name = 'Barred';
    this.group = null;
    this.analyser = null;
    this.view = null;
    this.scene = null;
    this.spectrum = null;
    this.bufferLength = 0;
    this.dataArray = null;
    this.visualArray = null;
    this.fsize = 4096;
    this.numBars = 64;
    this.vertexShader = ['void main() {', '  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );', '}'].join('\n');
    this.fragmentShader = ['void main() {', '  gl_FragColor = vec4( gl_FragCoord.y/500.0, 0, gl_FragCoord.y/1000.0, 1.0 );', '}'].join('\n');
  }
  init(audioAnalyser, view) {
    this.analyser = audioAnalyser.analyser;
    this.view = view;
    this.scene = view.scene;
  }
  make() {
    this.group = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Object3D();
    this.spectrum = new spectrum();
    this.analyser.fftSize = this.fsize;
    this.bufferLength = this.analyser.frequencyBinCount;
    this.dataArray = new Uint8Array(this.bufferLength);
    this.view.useOrthographicCamera();
    let positionX = -20 * (this.numBars / 2);
    for (let i = 0; i < this.numBars; i++) {
      const geometry = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.PlaneGeometry(18, 5, 1);
      const uniforms = {};
      const material = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.ShaderMaterial({
        uniforms: uniforms,
        vertexShader: this.vertexShader,
        fragmentShader: this.fragmentShader
      });
      const plane = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Mesh(geometry, material);
      plane.position.x = positionX;
      positionX += 20;
      this.group.add(plane);
    }
    this.scene.add(this.group);
  }
  destroy() {
    if (this.scene && this.group) {
      this.scene.remove(this.group);
    }
  }
  render() {
    if (!this.analyser || !this.group) return;
    this.analyser.getByteFrequencyData(this.dataArray);
    this.visualArray = this.spectrum.getVisualBins(this.dataArray, this.numBars, 4, 1300);
    if (this.group) {
      for (let i = 0; i < this.visualArray.length; i++) {
        this.group.children[i].geometry.attributes.position.array[1] = this.visualArray[i];
        this.group.children[i].geometry.attributes.position.array[4] = this.visualArray[i];
        this.group.children[i].geometry.attributes.position.needsUpdate = true;
      }
    }
  }
}
/* harmony default export */ const barred = ({
  name: 'Barred',
  description: 'Traditional bar visualization with vertical bars',
  class: Barred
});
;// ./presets/hillfog.js

class HillFog {
  constructor() {
    this.name = 'Hill Fog';
    this.geometry = null;
    this.analyser = null;
    this.view = null;
    this.scene = null;
    this.plane = null;
    this.vertexShader = ['void main() {', '  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );', '}'].join('\n');
    this.fragmentShader = ['void main() {', '  gl_FragColor = vec4( gl_FragCoord.y/500.0, 0, gl_FragCoord.y/1000.0, 1.0 );', '}'].join('\n');
  }
  init(audioAnalyser, view) {
    this.analyser = audioAnalyser.analyser;
    this.view = view;
    this.scene = view.scene;
  }
  make() {
    this.view.useOrthographicCamera();
    this.geometry = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.PlaneGeometry(900, 40, 127);
    const uniforms = {};
    const material = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.ShaderMaterial({
      uniforms: uniforms,
      vertexShader: this.vertexShader,
      fragmentShader: this.fragmentShader
    });
    this.plane = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Mesh(this.geometry, material);
    this.scene.add(this.plane);
  }
  destroy() {
    if (this.scene && this.plane) {
      this.scene.remove(this.plane);
    }
  }
  render() {
    if (!this.analyser || !this.geometry) return;
    this.analyser.fftSize = 256;
    const bufferLength = this.analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    this.analyser.getByteTimeDomainData(dataArray);
    if (this.geometry) {
      for (let i = 0; i < bufferLength; i++) {
        this.geometry.attributes.position.array[i * 3 + 1] = dataArray[i] / 3;
      }
      this.geometry.attributes.position.needsUpdate = true;
    }
  }
}
/* harmony default export */ const hillfog = ({
  name: 'Hill Fog',
  description: 'Waveform visualization creating a foggy hill effect',
  class: HillFog
});
;// ./presets/tricentric.js


class Tricentric {
  constructor() {
    this.name = 'Tricentric';
    this.group = null;
    this.analyser = null;
    this.view = null;
    this.scene = null;
    this.spectrum = null;
    this.bufferLength = 0;
    this.dataArray = null;
    this.visualArray = null;
    this.fsize = 4096;
    this.numBars = 32;
    this.vertexShader = ['void main() {', '  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );', '}'].join('\n');
    this.fragmentShader = ['uniform vec3 col;', 'uniform float alpha;', 'void main() {', '  gl_FragColor = vec4( col.r, col.g, col.b, alpha );', '}'].join('\n');
  }
  init(audioAnalyser, view) {
    this.analyser = audioAnalyser.analyser;
    this.view = view;
    this.scene = view.scene;
  }
  make() {
    this.group = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Object3D();
    this.spectrum = new spectrum();
    this.analyser.fftSize = this.fsize;
    this.bufferLength = this.analyser.frequencyBinCount;
    this.dataArray = new Uint8Array(this.bufferLength);
    this.view.usePerspectiveCamera();
    this.view.camera.position.y = 0;
    let positionZ = 498;
    for (let i = 0; i < this.numBars; i++) {
      const geometry = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.CylinderGeometry(20, 20, 2, 3, 1, true);
      const uniforms = {
        col: {
          type: 'c',
          value: new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color('hsl(250, 100%, 70%)')
        },
        alpha: {
          type: 'f',
          value: 1
        }
      };
      const material = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.ShaderMaterial({
        uniforms: uniforms,
        vertexShader: this.vertexShader,
        fragmentShader: this.fragmentShader,
        side: external_commonjs_three_commonjs2_three_amd_three_root_THREE_.DoubleSide
      });
      const cylinder = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Mesh(geometry, material);
      cylinder.position.z = positionZ;
      cylinder.rotation.x = Math.PI / 2;
      positionZ -= 5;
      this.group.add(cylinder);
    }
    this.scene.add(this.group);
  }
  destroy() {
    if (this.scene && this.group) {
      this.scene.remove(this.group);
    }
  }
  render() {
    if (!this.analyser || !this.group) return;
    this.analyser.getByteFrequencyData(this.dataArray);
    this.visualArray = this.spectrum.getVisualBins(this.dataArray, 32, 0, 1300);
    const avg = this.arrayAverage(this.visualArray);
    this.view.camera.rotation.z += avg <= 1 ? 0 : Math.pow(avg / 8192 + 1, 2) - 1;
    if (this.group) {
      for (let i = 0; i < this.visualArray.length; i++) {
        this.setUniformColor(i, 308 - this.visualArray[i], parseInt(avg / 255 * 40) + 60, parseInt(this.visualArray[i] / 255 * 25) + 45, this.visualArray[i]);
        const scale = this.visualArray[i] / 255 * (avg / 255) + 0.25;
        this.group.children[i].scale.x = scale;
        this.group.children[i].scale.y = scale;
        this.group.children[i].scale.z = scale;
      }
    }
  }
  setUniformColor(groupIndex, h, s, l, _factor) {
    this.group.children[groupIndex].material.uniforms.col.value = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color(`hsl(${h}, ${s}%, ${l}%)`);
    this.group.children[groupIndex].material.uniforms.alpha.value = s / 100;
  }
  arrayAverage(arr) {
    let sum = 0;
    for (let i = 0; i < arr.length; i++) {
      sum += arr[i];
    }
    return sum / arr.length;
  }
}
/* harmony default export */ const tricentric = ({
  name: 'Tricentric',
  description: 'Rotating cylindrical visualization with dynamic scaling',
  class: Tricentric
});
;// ./presets/fracture.js


class Fracture {
  constructor() {
    this.name = 'Fracture';
    this.group = null;
    this.group2 = null;
    this.analyser = null;
    this.view = null;
    this.scene = null;
    this.spectrum = null;
    this.bufferLength = 0;
    this.dataArray = null;
    this.visualArray = null;
    this.fsize = 4096;
    this.numBars = 128;
    this.numBands = 64;
    this.barLen = 150;
    this.barGap = 10;
    this.lastLoudness = 0;
    this.v = this.numBars * 3 * 2 * 2;
    this.vertexShader = ['varying vec4 pos;', 'void main() {', '  pos = modelViewMatrix * vec4( position, 1.0 );', '  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );', '}'].join('\n');
    this.fragmentShader = ['uniform vec3 col;', 'varying vec4 pos;', 'void main() {', '  gl_FragColor = vec4( -pos.z/500.0 * col.r, -pos.z/500.0 * col.g, -pos.z/500.0 * col.b, 1 );', '}'].join('\n');
  }
  init(audioAnalyser, view) {
    this.analyser = audioAnalyser.analyser;
    this.view = view;
    this.scene = view.scene;
  }
  make() {
    this.group = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Object3D();
    this.spectrum = new spectrum();
    this.analyser.fftSize = this.fsize;
    this.bufferLength = this.analyser.frequencyBinCount;
    this.dataArray = new Uint8Array(this.bufferLength);
    this.view.renderer.autoClearColor = true;
    this.view.renderer.setClearColor(new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color('hsl(0, 0%, 100%)'), 1);
    this.view.usePerspectiveCamera();
    this.view.camera.position.y = 0;
    this.view.camera.position.z = 0;
    let positionZ = 10;
    for (let i = 0; i < this.numBands; i++) {
      const geometry = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.PlaneGeometry(this.barLen * 2, 10, this.numBars * 2 - 1);
      const uniforms = {
        col: {
          type: 'c',
          value: new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color('hsl(240, 100%, 50%)')
        }
      };
      const material = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.ShaderMaterial({
        uniforms: uniforms,
        vertexShader: this.vertexShader,
        fragmentShader: this.fragmentShader
      });
      const plane = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Mesh(geometry, material);
      plane.rotation.x = -Math.PI / 2;
      plane.position.y = -10;
      plane.position.z = positionZ;
      positionZ -= this.barGap;
      this.group.add(plane);
    }
    this.scene.add(this.group);

    // Create mirrored group
    this.group2 = this.group.clone();
    this.group2.rotation.z = Math.PI;
    this.scene.add(this.group2);
  }
  destroy() {
    if (this.scene && this.group) {
      this.scene.remove(this.group);
    }
    if (this.scene && this.group2) {
      this.scene.remove(this.group2);
    }
    if (this.view.renderer) {
      this.view.renderer.autoClearColor = false;
    }
  }
  render() {
    if (!this.analyser || !this.group) return;
    this.analyser.getByteFrequencyData(this.dataArray);
    this.visualArray = this.spectrum.getVisualBins(this.dataArray, this.numBars, -200, 1300);
    const loudness = this.getLoudness(this.dataArray);

    // Smooth loudness (prepared for future features)
    const _smoothLoudness = (loudness + this.lastLoudness) / 2; // eslint-disable-line no-unused-vars

    this.view.camera.rotation.z -= loudness <= 1 ? 0 : (Math.pow(loudness / 8192 + 1, 2) - 1) / 2;
    if (this.group) {
      const yOffset = loudness <= 1 ? -10 : -10 + Math.min(loudness / 255 * 20, 9.8);
      this.group.position.y = yOffset;
      this.group2.position.y = -yOffset;
      for (let c = 0; c < this.group.children.length; c++) {
        const zMovement = loudness <= 1 ? 0 : (Math.pow(loudness / 8192 + 1, 2) - 1) * loudness * 1.7;
        this.group.children[c].position.z += zMovement;
        this.group2.children[c].position.z += zMovement;

        // Reset position when out of sight
        if (this.group.children[c].position.z > 20) {
          this.group.children[c].position.z -= this.numBands * this.barGap;
          this.group2.children[c].position.z -= this.numBands * this.barGap;
        }
        this.setUniformColor(c, loudness);

        // Update geometry based on visualArray
        for (let i = 0; i < this.visualArray.length; i++) {
          if (c % 2 !== 0) {
            this.group.children[c].geometry.attributes.position.array[i * 3 + 2] = this.visualArray[i] / 10;
            this.group.children[c].geometry.attributes.position.needsUpdate = true;
          } else {
            const index = this.v / 2 - 3 - (this.numBars * 3 + i * 3) + 2 + this.numBars * 3;
            this.group.children[c].geometry.attributes.position.array[index] = this.visualArray[i] / 10;
            this.group.children[c].geometry.attributes.position.needsUpdate = true;
          }
        }
      }
    }
    this.lastLoudness = loudness;
  }
  setUniformColor(groupIndex, loudness) {
    const h = this.modn(250 - loudness * 2.2, 360);
    this.group.children[groupIndex].material.uniforms.col.value = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color(`hsl(${h}, 100%, 50%)`);
  }
  getLoudness(arr) {
    let sum = 0;
    for (let i = 0; i < arr.length; i++) {
      sum += arr[i];
    }
    return sum / arr.length;
  }
  modn(n, m) {
    return (n % m + m) % m;
  }
}
/* harmony default export */ const fracture = ({
  name: 'Fracture',
  description: 'Complex layered plane visualization with depth effects',
  class: Fracture
});
;// ./presets/siphon.js


class Siphon {
  constructor() {
    this.name = 'Siphon';
    this.group = null;
    this.analyser = null;
    this.view = null;
    this.scene = null;
    this.spectrum = null;
    this.bufferLength = 0;
    this.dataArray = null;
    this.visualArray = null;
    this.fsize = 4096;
    this.numBands = 36;
    this.numBars = 128;
    this.barLen = 10;
    this.barGap = 8;
    this.currentBand = 0;
    this.v = this.numBars * 3 * 2 * 2;
    this.lastLoudness = 0;
    this.cylRadius = 100;
    this.vertexShader = ['varying vec4 pos;', 'void main() {', '  pos = modelViewMatrix * vec4( position, 1.0 );', '  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );', '}'].join('\n');
    this.fragmentShader = ['uniform vec3 col;', 'varying vec4 pos;', 'void main() {', '  gl_FragColor = vec4( col.r, col.g, col.b, 1.0 );', '}'].join('\n');
  }
  init(audioAnalyser, view) {
    this.analyser = audioAnalyser.analyser;
    this.view = view;
    this.scene = view.scene;
  }
  make() {
    this.group = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Object3D();
    this.spectrum = new spectrum();
    this.analyser.fftSize = this.fsize;
    this.bufferLength = this.analyser.frequencyBinCount;
    this.dataArray = new Uint8Array(this.bufferLength);
    this.view.usePerspectiveCamera();
    this.view.camera.position.y = 0;
    this.view.camera.position.z = 0;
    this.view.renderer.autoClearColor = true;
    this.view.renderer.setClearColor(new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color('hsl(0, 0%, 100%)'), 1);
    let posX = 0;
    for (let i = 0; i < this.numBands; i++) {
      const geometry = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.CylinderGeometry(this.cylRadius, this.cylRadius, this.barLen, this.numBars * 2 - 1, 1, true);
      const uniforms = {
        col: {
          type: 'c',
          value: new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color('hsl(240, 100%, 50%)')
        }
      };
      const material = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.ShaderMaterial({
        uniforms: uniforms,
        vertexShader: this.vertexShader,
        fragmentShader: this.fragmentShader,
        side: external_commonjs_three_commonjs2_three_amd_three_root_THREE_.BackSide
      });
      const cylinder = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Mesh(geometry, material);
      cylinder.rotation.z = Math.PI / 2;
      cylinder.rotation.y = Math.PI / 2;
      cylinder.position.z = posX;
      posX -= this.barGap;
      this.group.add(cylinder);
    }
    this.group.rotation.z = -Math.PI / 2;
    this.scene.add(this.group);
  }
  destroy() {
    if (this.scene && this.group) {
      this.scene.remove(this.group);
    }
    if (this.view.renderer) {
      this.view.renderer.autoClearColor = false;
    }
  }
  render() {
    if (!this.analyser || !this.group) return;
    this.analyser.getByteFrequencyData(this.dataArray);
    this.visualArray = this.spectrum.getVisualBins(this.dataArray, this.numBars, 4, 1300);
    const loudness = this.getLoudness(this.dataArray);

    // Smooth loudness (prepared for future features)
    const _smoothLoudness = (loudness + this.lastLoudness) / 2; // eslint-disable-line no-unused-vars

    if (this.group) {
      const scale = 1 - Math.min(loudness / 255, 0.80);
      this.group.scale.x = scale;
      this.group.scale.y = scale;
      for (let c = 0; c < this.group.children.length; c++) {
        const zMovement = loudness <= 1 ? 0 : (Math.pow(loudness / 8192 + 1, 2) - 1) * loudness * 4;
        this.group.children[c].position.z += zMovement;

        // Reset position when out of sight
        if (this.group.children[c].position.z > 10) {
          this.group.children[c].position.z -= this.numBands * this.barGap;
          this.currentBand = c;
        }
      }

      // Update geometry based on visualArray
      for (let i = 0; i < this.visualArray.length; i++) {
        this.scaleGroupVectorLength(this.currentBand, i * 3 + this.numBars * 6, -this.visualArray[i] / 3.5 - loudness / 7);
        this.scaleGroupVectorLength(this.currentBand, this.v / 2 - 3 - (this.numBars * 3 + i * 3) + this.numBars * 3 + this.numBars * 6, -this.visualArray[i] / 3.5 - loudness / 7);
        this.group.children[this.currentBand].geometry.attributes.position.needsUpdate = true;
      }
      this.setUniformColor(this.currentBand, loudness);
    }
    this.lastLoudness = loudness;
  }
  scaleGroupVectorLength(groupC, groupI, length) {
    const v3 = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Vector3(this.group.children[groupC].geometry.attributes.position.array[groupI + 0], this.group.children[groupC].geometry.attributes.position.array[groupI + 1], this.group.children[groupC].geometry.attributes.position.array[groupI + 2]);
    const scalar = (length + this.cylRadius) / v3.distanceTo(new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Vector3(0, 0, 0));
    this.group.children[groupC].geometry.attributes.position.array[groupI + 0] *= scalar;
    this.group.children[groupC].geometry.attributes.position.array[groupI + 1] *= scalar;
    this.group.children[groupC].geometry.attributes.position.array[groupI + 2] *= scalar;
  }
  setUniformColor(groupIndex, loudness) {
    const h = this.modn(250 - loudness * 7, 360);
    this.group.children[groupIndex].material.uniforms.col.value = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color(`hsl(${h}, 100%, 50%)`);
    this.view.renderer.setClearColor(new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color(`hsl(${(h + 180) % 360}, 100%, 97%)`), 1);
  }
  getLoudness(arr) {
    let sum = 0;
    for (let i = 0; i < arr.length; i++) {
      sum += arr[i];
    }
    return sum / arr.length;
  }
  modn(n, m) {
    return (n % m + m) % m;
  }
}
/* harmony default export */ const siphon = ({
  name: 'Siphon',
  description: 'Tubular visualization with dynamic scaling and color effects',
  class: Siphon
});
;// ./presets/silk.js


class Silk {
  constructor() {
    this.name = 'Silk';
    this.group = null;
    this.group2 = null;
    this.group3 = null;
    this.group4 = null;
    this.bgPlane = null;
    this.analyser = null;
    this.view = null;
    this.scene = null;
    this.spectrum = null;
    this.bufferLength = 0;
    this.dataArray = null;
    this.visualArray = null;
    this.fsize = 4096;
    this.numBars = 512;
    this.barWidth = 10;
    this.barGap = 0.12;
    this.loudness = 0;
    this.lastLoudness = 0;
    this.vertexShader = ['void main() {', '  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );', '}'].join('\n');
    this.fragmentShader = ['uniform vec3 col;', 'void main() {', '  gl_FragColor = vec4( col.r, col.g, col.b, 1.0 );', '}'].join('\n');
    this.bgFragmentShader = ['void main() {', '  gl_FragColor = vec4( 1.0, 1.0, 1.0, 0.2 );', '}'].join('\n');
  }
  init(audioAnalyser, view) {
    this.analyser = audioAnalyser.analyser;
    this.view = view;
    this.scene = view.scene;
  }
  make() {
    this.group = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Object3D();
    this.spectrum = new spectrum();
    this.analyser.fftSize = this.fsize;
    this.bufferLength = this.analyser.frequencyBinCount;
    this.dataArray = new Uint8Array(this.bufferLength);
    this.view.usePerspectiveCamera();
    this.view.camera.position.x = 0;
    this.view.camera.position.y = 0;
    this.view.camera.position.z = 0;
    this.view.renderer.setClearColor(new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color(0xfdfdfd), 1);
    this.view.renderer.clear();
    this.view.renderer.autoClearColor = false;
    let posX = 3;
    for (let i = 0; i < this.numBars; i++) {
      const geometry = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.CircleGeometry(10, 6);
      const uniforms = {
        col: {
          type: 'c',
          value: new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color('hsl(240, 100%, 50%)')
        }
      };
      const material = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.ShaderMaterial({
        uniforms: uniforms,
        vertexShader: this.vertexShader,
        fragmentShader: this.fragmentShader,
        side: external_commonjs_three_commonjs2_three_amd_three_root_THREE_.DoubleSide
      });
      const circle = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Mesh(geometry, material);
      circle.position.x = posX;
      circle.position.y = 0;
      circle.position.z = -50;
      posX += this.barGap;
      const pivot = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Object3D();
      pivot.add(circle);
      this.group.add(pivot);
    }
    this.scene.add(this.group);

    // Create mirrored groups
    this.group2 = this.group.clone();
    this.group2.rotation.z = Math.PI;
    this.scene.add(this.group2);
    this.group3 = this.group.clone();
    this.group3.rotation.z = Math.PI;
    this.scene.add(this.group3);
    this.group4 = this.group.clone();
    this.scene.add(this.group4);

    // Background plane
    const bgGeometry = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.PlaneGeometry(2000, 2000, 1, 1);
    const bgMaterial = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.ShaderMaterial({
      uniforms: {},
      vertexShader: this.vertexShader,
      fragmentShader: this.bgFragmentShader,
      transparent: true,
      depthWrite: false
    });
    this.bgPlane = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Mesh(bgGeometry, bgMaterial);
    this.bgPlane.position.x = 0;
    this.bgPlane.position.y = 0;
    this.bgPlane.position.z = -60;
    this.scene.add(this.bgPlane);
  }
  destroy() {
    if (this.scene) {
      if (this.group) this.scene.remove(this.group);
      if (this.group2) this.scene.remove(this.group2);
      if (this.group3) this.scene.remove(this.group3);
      if (this.group4) this.scene.remove(this.group4);
      if (this.bgPlane) this.scene.remove(this.bgPlane);
    }
    if (this.view.renderer) {
      this.view.renderer.autoClearColor = true;
      this.view.renderer.setClearColor(new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color(0xffffff), 0);
      this.view.renderer.clear();
    }
  }
  reset() {
    if (this.group) {
      for (let i = 0; i < this.group.children.length; i++) {
        this.group.children[i].position.y = 0;
        this.group2.children[i].position.y = 0;
        this.group3.children[i].position.y = 0;
        this.group4.children[i].position.y = 0;
      }
    }
  }
  render() {
    if (!this.analyser || !this.group) return;
    this.analyser.getByteFrequencyData(this.dataArray);
    this.visualArray = this.spectrum.getVisualBins(this.dataArray, this.numBars, 6, 1300);
    this.loudness = this.getLoudness(this.dataArray);

    // Smooth loudness
    this.loudness = (this.loudness + this.lastLoudness) / 2;
    if (this.group) {
      for (let i = 0; i < this.visualArray.length; i++) {
        this.setUniformColor(i, this.loudness);
        const yOffset = this.visualArray[i] / 5;
        this.group.children[i].position.y += yOffset;
        this.group2.children[i].position.y -= yOffset;
        this.group3.children[i].position.y -= yOffset;
        this.group4.children[i].position.y += yOffset;
      }
    }
    this.lastLoudness = this.loudness;
  }
  setUniformColor(groupIndex, loudness) {
    if (this.group.children[groupIndex] && this.group.children[groupIndex].children[0]) {
      const h = this.modn(250 - loudness * 2.2, 360);
      const color = new external_commonjs_three_commonjs2_three_amd_three_root_THREE_.Color(`hsl(${h}, 100%, 50%)`);
      this.group.children[groupIndex].children[0].material.uniforms.col.value = color;
      this.group2.children[groupIndex].children[0].material.uniforms.col.value = color;
      this.group3.children[groupIndex].children[0].material.uniforms.col.value = color;
      this.group4.children[groupIndex].children[0].material.uniforms.col.value = color;
    }
  }
  getLoudness(arr) {
    let sum = 0;
    for (let i = 0; i < arr.length; i++) {
      sum += arr[i];
    }
    return sum / arr.length;
  }
  modn(n, m) {
    return (n % m + m) % m;
  }
}
/* harmony default export */ const silk = ({
  name: 'Silk',
  description: 'Flowing circular patterns with silk-like movement',
  class: Silk
});
;// ./presets/index.js








// Export individual presets


// Export presets collection (similar to Butterchurn's getPresets())
function getPresets() {
  return {
    'Iris': iris,
    'Barred': barred,
    'Hill Fog': hillfog,
    'Tricentric': tricentric,
    'Fracture': fracture,
    'Siphon': siphon,
    'Silk': silk
  };
}

// Default export for convenience
/* harmony default export */ const presets = ({
  iris: iris,
  barred: barred,
  hillfog: hillfog,
  tricentric: tricentric,
  fracture: fracture,
  siphon: siphon,
  silk: silk,
  getPresets
});
;// ./lib/index.js


/* harmony default export */ const lib = (vissonance);


// Compatibility for CommonJS
if (typeof module !== 'undefined' && module.exports) {
  module.exports = vissonance;
  module.exports.presets = presets_namespaceObject;
  module.exports.default = vissonance;
}
/******/ 	return __webpack_exports__;
/******/ })()
;
});