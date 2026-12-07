/**
 * VideoForge Pro - Interactive 3D & Immersive Storytelling Engine
 * Three.js WebGL spatial hero with Fresnel GLSL prism, gyroscopic rings,
 * cursor parallax, scroll-driven storytelling, and 10-theme live color sync.
 */

export const Spatial3D = {
  _renderer: null,
  _scene: null,
  _camera: null,
  _rafId: 0,
  _visible: true,
  _targetPointer: { x: 0, y: 0 },
  _currentPointer: { x: 0, y: 0 },
  _scrollProgress: 0,
  _uniforms: null,
  _rings: [],
  _particles: null,
  _wireMesh: null,
  _coreMesh: null,
  _resizeObserver: null,
  _intersectionObserver: null,

  async init() {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this._initTiltAndReveals();
      return;
    }

    const canvas = document.getElementById('hub3dCanvas');
    const hero = document.querySelector('.hub-hero');
    const hubScroller = document.getElementById('project-hub-space');
    if (!canvas || !hero) return;

    this._initTiltAndReveals();

    let THREE;
    try {
      THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js');
    } catch (err) {
      console.warn('Three.js CDN load skipped:', err);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(dpr);
    this._renderer = renderer;

    const scene = new THREE.Scene();
    this._scene = scene;

    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 100);
    camera.position.set(0, 0, 7.2);
    this._camera = camera;

    const { acc, acc2 } = this._readThemeColors(THREE);

    // Custom Fresnel + Iridescent Prism Shader
    const uniforms = {
      uTime: { value: 0 },
      uAcc: { value: acc.clone() },
      uAcc2: { value: acc2.clone() },
      uPointer: { value: new THREE.Vector2(0, 0) }
    };
    this._uniforms = uniforms;

    const coreGeo = new THREE.TorusKnotGeometry(1.18, 0.34, 160, 28, 2, 3);
    const coreMat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        varying vec2 vUv;
        uniform float uTime;
        void main() {
          vUv = uv;
          vec3 pos = position;
          pos += normal * (sin(pos.x * 3.0 + uTime * 1.4) * 0.025);
          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        varying vec2 vUv;
        uniform float uTime;
        uniform vec3 uAcc;
        uniform vec3 uAcc2;
        uniform vec2 uPointer;
        void main() {
          float fresnel = pow(1.0 - max(dot(vNormal, vViewDir), 0.0), 2.4);
          float wave = 0.5 + 0.5 * sin(vUv.x * 12.0 - uTime * 1.8 + uPointer.x * 2.0);
          vec3 col = mix(uAcc2, uAcc, wave);
          vec3 base = mix(vec3(0.05, 0.06, 0.1), col, 0.28 + fresnel * 0.85);
          float alpha = clamp(0.22 + fresnel * 0.78, 0.0, 0.96);
          gl_FragColor = vec4(base + col * fresnel * 0.45, alpha);
        }
      `
    });

    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.position.set(2.35, 0.05, 0);
    scene.add(coreMesh);
    this._coreMesh = coreMesh;

    // Precision Wireframe Cage around Prism
    const wireGeo = new THREE.IcosahedronGeometry(1.95, 1);
    const wireMat = new THREE.MeshBasicMaterial({
      color: acc,
      wireframe: true,
      transparent: true,
      opacity: 0.14
    });
    const wireMesh = new THREE.Mesh(wireGeo, wireMat);
    wireMesh.position.copy(coreMesh.position);
    scene.add(wireMesh);
    this._wireMesh = wireMesh;

    // Gyroscopic Cinema Lens Rings
    const ringSpecs = [
      { r: 2.25, tube: 0.015, tiltX: 0.9, tiltY: 0.4, color: acc, opacity: 0.45 },
      { r: 2.65, tube: 0.012, tiltX: -0.6, tiltY: 0.8, color: acc2, opacity: 0.35 },
      { r: 3.05, tube: 0.009, tiltX: 0.3, tiltY: -0.9, color: acc, opacity: 0.22 }
    ];
    this._rings = ringSpecs.map((spec) => {
      const geo = new THREE.TorusGeometry(spec.r, spec.tube, 12, 120);
      const mat = new THREE.MeshBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: spec.opacity
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(coreMesh.position);
      m.rotation.set(spec.tiltX, spec.tiltY, 0);
      scene.add(m);
      return m;
    });

    // Volumetric Spatial Particles
    const count = 420;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 16;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 8;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 8 - 1.5;
      const c = i % 3 === 0 ? acc : acc2;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const pMat = new THREE.PointsMaterial({
      size: 0.045,
      vertexColors: true,
      transparent: true,
      opacity: 0.75
    });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);
    this._particles = particles;

    // Resize Observer (Zero layout thrash)
    const resize = () => {
      const w = hero.clientWidth || window.innerWidth;
      const h = hero.clientHeight || 360;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      // Center prism nicely on mobile viewports
      const isNarrow = w < 768;
      coreMesh.position.x = isNarrow ? 0 : 2.35;
      coreMesh.scale.setScalar(isNarrow ? 0.72 : 1.0);
      wireMesh.position.copy(coreMesh.position);
      wireMesh.scale.setScalar(isNarrow ? 0.72 : 1.0);
      this._rings.forEach((r) => {
        r.position.copy(coreMesh.position);
        r.scale.setScalar(isNarrow ? 0.72 : 1.0);
      });
    };
    resize();
    this._resizeObserver = new ResizeObserver(resize);
    this._resizeObserver.observe(hero);

    // Cursor & Touch Parallax
    const onPointerMove = (ev) => {
      const pt = ev.touches ? ev.touches[0] : ev;
      if (!pt) return;
      this._targetPointer.x = (pt.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      this._targetPointer.y = -((pt.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('touchmove', onPointerMove, { passive: true });

    // Scroll-driven Storytelling Parallax
    if (hubScroller) {
      hubScroller.addEventListener('scroll', () => {
        const maxScroll = Math.max(1, hero.offsetHeight);
        this._scrollProgress = Math.min(1.5, hubScroller.scrollTop / maxScroll);
      }, { passive: true });
    }

    // Pause GPU loop when Hero is off-screen or tab hidden
    this._intersectionObserver = new IntersectionObserver(([entry]) => {
      this._visible = entry ? entry.isIntersecting : true;
      if (this._visible && !this._rafId) this._startLoop();
      if (!this._visible && this._rafId) this._stopLoop();
    }, { threshold: 0.05 });
    this._intersectionObserver.observe(hero);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this._stopLoop();
      else if (this._visible && !this._rafId) this._startLoop();
    });

    this._startLoop();
  },

  _startLoop() {
    if (this._rafId) return;
    const start = performance.now();
    const tick = (now) => {
      this._rafId = requestAnimationFrame(tick);
      if (!this._renderer || !this._scene || !this._camera) return;

      const t = (now - start) * 0.001;
      // Smooth spring lerp for pointer
      this._currentPointer.x += (this._targetPointer.x - this._currentPointer.x) * 0.06;
      this._currentPointer.y += (this._targetPointer.y - this._currentPointer.y) * 0.06;

      if (this._uniforms) {
        this._uniforms.uTime.value = t;
        this._uniforms.uPointer.value.set(this._currentPointer.x, this._currentPointer.y);
      }

      const sp = this._scrollProgress;
      if (this._coreMesh) {
        this._coreMesh.rotation.x = t * 0.22 + this._currentPointer.y * 0.35 + sp * 0.9;
        this._coreMesh.rotation.y = t * 0.34 + this._currentPointer.x * 0.45 + sp * 1.1;
      }
      if (this._wireMesh) {
        this._wireMesh.rotation.x = -t * 0.14 + this._currentPointer.y * 0.25;
        this._wireMesh.rotation.y = -t * 0.20 + this._currentPointer.x * 0.25;
      }
      this._rings.forEach((ring, idx) => {
        ring.rotation.z = t * (0.18 + idx * 0.08) * (idx % 2 === 0 ? 1 : -1);
        ring.rotation.x += 0.0015 * (idx + 1);
      });
      if (this._particles) {
        this._particles.rotation.y = t * 0.03 + this._currentPointer.x * 0.08;
        this._particles.position.y = -sp * 1.2;
      }

      this._camera.position.x = this._currentPointer.x * 0.45;
      this._camera.position.y = this._currentPointer.y * 0.30 - sp * 0.5;
      this._camera.position.z = 7.2 - sp * 1.4;
      this._camera.lookAt(this._coreMesh ? this._coreMesh.position.x * 0.35 : 0, -sp * 0.3, 0);

      this._renderer.render(this._scene, this._camera);
    };
    this._rafId = requestAnimationFrame(tick);
  },

  _stopLoop() {
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
  },

  _readThemeColors(THREE) {
    const cs = getComputedStyle(document.documentElement);
    const accHex = cs.getPropertyValue('--acc').trim() || '#e8ff47';
    const acc2Hex = cs.getPropertyValue('--acc2').trim() || '#47b8ff';
    return {
      acc: new THREE.Color(accHex),
      acc2: new THREE.Color(acc2Hex)
    };
  },

  async syncThemeColors() {
    if (!this._uniforms) return;
    try {
      const THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js');
      const { acc, acc2 } = this._readThemeColors(THREE);
      this._uniforms.uAcc.value.copy(acc);
      this._uniforms.uAcc2.value.copy(acc2);
      if (this._wireMesh?.material) this._wireMesh.material.color.copy(acc);
      this._rings.forEach((r, idx) => {
        if (r.material) r.material.color.copy(idx % 2 === 0 ? acc : acc2);
      });
    } catch {}
  },

  /**
   * Tactile 3D Perspective Card Tilt + Scroll Reveal Observer
   */
  _initTiltAndReveals() {
    const isTouch = window.matchMedia?.('(pointer: coarse)').matches;
    if (!isTouch) {
      document.addEventListener('pointermove', (e) => {
        const card = e.target.closest?.('.hub-proj-card, .hub-gallery-card, .upload-card');
        if (!card) return;
        const rect = card.getBoundingClientRect();
        const x = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
        const y = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
        card.style.transform = `perspective(900px) rotateX(${(-y * 7).toFixed(2)}deg) rotateY(${(x * 7).toFixed(2)}deg) translateY(-3px)`;
      }, { passive: true });

      document.addEventListener('pointerout', (e) => {
        const card = e.target.closest?.('.hub-proj-card, .hub-gallery-card, .upload-card');
        if (card && !card.contains(e.relatedTarget)) {
          card.style.transform = '';
        }
      }, { passive: true });
    }
  }
};
