(function () {
    const MIN_VIEWPORT_WIDTH = 1024;
    const POINTER_SMOOTHING = 0.085;
    const PARTICLE_COUNT = 1400;

    /**
     * @param {Function} fn
     */
    function ready(fn) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', /** @type {EventListener} */ (fn), {
                once: true,
            });
        } else {
            fn();
        }
    }

    /**
     * @param {number} value
     * @param {number} min
     * @param {number} max
     * @returns {number}
     */
    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    /**
     * Bolt Optimization:
     * - What: Cache `MediaQueryList` object from `window.matchMedia`.
     * - Why: Calling `window.matchMedia` repeatedly incurs unnecessary main-thread parsing and garbage collection overhead. The cached object's `.matches` property is reactive.
     * - Impact: Eliminates main-thread re-evaluation for subsequent checks.
     */
    /**
     * @param {string} msg
     * @param {Error|unknown} [e]
     */
    function logSafeWarning(msg, e) {
        if (
            typeof window !== 'undefined' &&
            window !== null &&
            window.console &&
            typeof window.console.warn === 'function'
        ) {
            window.console.warn(msg, e);
        }
    }

    /** @type {MediaQueryList | null} */
    let prefersReducedMotionMediaQuery = null;

    function prefersReducedMotion() {
        if (typeof window.matchMedia !== 'function') {
            return false;
        }
        try {
            if (prefersReducedMotionMediaQuery === null) {
                prefersReducedMotionMediaQuery = window.matchMedia(
                    '(prefers-reduced-motion: reduce)'
                );
            }
            return prefersReducedMotionMediaQuery ? prefersReducedMotionMediaQuery.matches : false;
        } catch (e) {
            // Fallback gracefully if matchMedia is unavailable or throws
            logSafeWarning('matchMedia failed in prefersReducedMotion:', e);
            return false;
        }
    }

    /** @param {boolean} forceEnabled */
    function createParticleContext(forceEnabled) {
        try {
            const canvas = document.createElement('canvas');
            // Additive point sprites use no depth test. Probe the same context we draw into.
            const options = {
                alpha: true,
                antialias: true,
                depth: false,
                failIfMajorPerformanceCaveat: !forceEnabled,
            };
            const gl = /** @type {WebGLRenderingContext | null} */ (
                canvas.getContext('webgl2', options) || canvas.getContext('webgl', options)
            );
            return gl ? { canvas, gl } : null;
        } catch (e) {
            logSafeWarning('WebGL context creation failed:', e);
            return null;
        }
    }

    function isSearchParamAvailable() {
        return (
            typeof window !== 'undefined' &&
            typeof window.location !== 'undefined' &&
            typeof window.URLSearchParams === 'function'
        );
    }

    /**
     * @param {string} msg
     * @param {Error|unknown} [e]
     */
    function logWarning(msg, e) {
        if (
            typeof window !== 'undefined' &&
            window !== null &&
            window.console &&
            typeof window.console.warn === 'function'
        ) {
            window.console.warn(msg, e);
        }
    }

    function getForceMode() {
        if (!isSearchParamAvailable()) {
            return null;
        }
        try {
            const searchStr = window.location.search || '';
            if (searchStr.length > 1000) {
                return null;
            }
            return new window.URLSearchParams(searchStr).get('ambient');
        } catch (e) {
            logWarning('URLSearchParams parsing failed:', e);
            return null;
        }
    }

    /**
     * Bolt Optimization:
     * - What: Cache `window.innerWidth` and `window.innerHeight` in module-scoped variables during `resize`, and read those cached values in `updatePointerTarget`.
     * - Why: Reading layout properties (`innerWidth`, `innerHeight`) in a high-frequency event listener like `pointermove` causes main-thread blocking, unnecessary overhead and potential layout thrashing.
     * - Impact: Measurably reduces main-thread blocking time during `pointermove` events by guaranteeing DOM reads happen at most once per `resize` event.
     */
    /**
     * @param {keyof Window} prop
     * @returns {number}
     */
    function getWindowDim(prop) {
        if (typeof window !== 'undefined') {
            const val = window[prop];
            return Math.max(1, typeof val === 'number' ? val : 1);
        }
        return 1;
    }
    let cachedWidth = getWindowDim('innerWidth');
    let cachedHeight = getWindowDim('innerHeight');

    function updateCachedDimensions() {
        cachedWidth = getWindowDim('innerWidth');
        cachedHeight = getWindowDim('innerHeight');
    }

    /**
     * @param {PointerEvent|MouseEvent} event
     * @param {{ set: (x: number, y: number) => void }} target
     */
    function updatePointerTarget(event, target) {
        const px = clamp(event.clientX / cachedWidth, 0, 1);
        const py = clamp(1 - event.clientY / cachedHeight, 0, 1);
        target.set(px, py);
    }

    /**
     * @param {number} [count]
     */
    function createParticleSystem(count) {
        const particleCount = Math.max(200, count || PARTICLE_COUNT);
        const positions = new Float32Array(particleCount * 3);
        const sizes = new Float32Array(particleCount);

        for (let i = 0; i < particleCount; i += 1) {
            const angle = Math.random() * Math.PI * 2;
            const radius = 3.5 + Math.random() * 12.0;
            const height = -6 + Math.random() * 12;
            positions[i * 3 + 0] = Math.cos(angle) * radius;
            positions[i * 3 + 1] = height;
            positions[i * 3 + 2] = Math.sin(angle) * radius;
            sizes[i] = 0.04 + Math.random() * 0.16;
        }

        return { positions, sizes };
    }

    const vertexShader = `
        precision highp float;
        attribute vec3 position;
        uniform mat4 modelViewMatrix;
        uniform mat4 projectionMatrix;
        uniform float time;
        uniform vec2 pointer;
        attribute float aSize;
        varying float vAlpha;
        void main() {
            vec3 transformed = position;
            transformed.xz += normalize(position.xz + 0.001) * sin(time * 0.12 + length(position.xz) * 0.35) * 0.18;
            transformed.y += sin(time * 0.18 + pointer.y * 5.0 + position.y * 0.12) * 0.24;
            vAlpha = 0.35 + 0.45 * abs(sin(time * 0.6 + dot(position.xy, vec2(0.17, 0.13))));
            vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            gl_PointSize = aSize * 420.0 / -mvPosition.z;
        }
    `;
    const fragmentShader = `
        precision highp float;
        varying float vAlpha;
        void main() {
            float dist = length(gl_PointCoord - 0.5);
            float alpha = smoothstep(0.5, 0.0, dist) * vAlpha;
            gl_FragColor = vec4(vec3(1.0), alpha);
        }
    `;

    /**
     * @param {WebGLRenderingContext} gl
     * @param {ReturnType<typeof createParticleSystem>} data
     */
    function setupRenderer(gl, data) {
        const program = gl.createProgram();
        if (!program) {
            throw new Error('WebGL program allocation failed');
        }

        /** @param {number} type @param {string} source */
        function attach(type, source) {
            const shader = gl.createShader(type);
            if (!shader) {
                throw new Error('WebGL shader allocation failed');
            }
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
        }

        attach(gl.VERTEX_SHADER, vertexShader);
        attach(gl.FRAGMENT_SHADER, fragmentShader);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            const message = gl.getProgramInfoLog(program);
            gl.deleteProgram(program);
            throw new Error(message || 'WebGL shader link failed');
        }
        gl.useProgram(program);

        /** @param {string} name @param {Float32Array} values @param {number} size */
        function attribute(name, values, size) {
            const location = gl.getAttribLocation(program, name);
            const buffer = gl.createBuffer();
            if (!buffer) {
                throw new Error('WebGL buffer allocation failed');
            }
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(location);
            gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
        }

        attribute('position', data.positions, 3);
        attribute('aSize', data.sizes, 1);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        return {
            time: gl.getUniformLocation(program, 'time'),
            pointer: gl.getUniformLocation(program, 'pointer'),
            view: gl.getUniformLocation(program, 'modelViewMatrix'),
            projection: gl.getUniformLocation(program, 'projectionMatrix'),
        };
    }

    /** @param {number} aspect */
    function perspective(aspect) {
        const near = 0.1;
        const far = 120;
        const f = 1 / Math.tan((40 * Math.PI) / 360);
        // prettier-ignore
        return new Float32Array([
            f / aspect, 0, 0, 0,
            0, f, 0, 0,
            0, 0, (far + near) / (near - far), -1,
            0, 0, 2 * far * near / (near - far), 0,
        ]);
    }

    /**
     * The camera always looks at the origin with world Y up. Its yaw and
     * the particle field's Y rotation therefore combine into one angle.
     * @param {Float32Array} matrix
     * @param {number} x
     * @param {number} y
     * @param {number} z
     * @param {number} rotationY
     * @param {number} rotationZ
     */
    function updateView(matrix, x, y, z, rotationY, rotationZ) {
        const radius = Math.hypot(x, z);
        const distance = Math.hypot(radius, y);
        const sx = y / distance;
        const cx = radius / distance;
        const yaw = rotationY - Math.atan2(x, z);
        const sy = Math.sin(yaw);
        const cy = Math.cos(yaw);
        const sz = Math.sin(rotationZ);
        const cz = Math.cos(rotationZ);

        // Column-major Rx(pitch) * Ry(yaw) * Rz(roll), translated along camera Z.
        matrix[0] = cy * cz;
        matrix[1] = cx * sz + sx * sy * cz;
        matrix[2] = sx * sz - cx * sy * cz;
        matrix[4] = -cy * sz;
        matrix[5] = cx * cz - sx * sy * sz;
        matrix[6] = sx * cz + cx * sy * sz;
        matrix[8] = sy;
        matrix[9] = -sx * cy;
        matrix[10] = cx * cy;
        matrix[14] = -distance;
        matrix[15] = 1;
    }

    /**
     * @param {string | null} forceMode
     * @returns {number}
     */
    function getMultiplier(forceMode) {
        if (forceMode === 'trace' || forceMode === 'debug') {
            return 1.5;
        }
        if (forceMode === 'lite') {
            return 0.6;
        }
        return 1;
    }

    /**
     * @param {string | null} forceMode
     */
    async function initParticles(forceMode, context = createParticleContext(false)) {
        if (!context) {
            throw new Error('WebGL unavailable');
        }
        const { canvas, gl } = context;

        const data = createParticleSystem(Math.round(PARTICLE_COUNT * getMultiplier(forceMode)));
        let uniforms = setupRenderer(gl, data);
        const view = new Float32Array(16);
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        canvas.classList.add('ambient-canvas', 'ambient-quantum-canvas');
        canvas.setAttribute('aria-hidden', 'true');
        Object.assign(canvas.style, {
            position: 'fixed',
            top: '0',
            left: '0',
            width: '100vw',
            height: '100vh',
            pointerEvents: 'none',
            zIndex: '1',
        });
        document.body.appendChild(canvas);

        let pointerX = 0.5;
        let pointerY = 0.5;
        const target = {
            x: 0.5,
            y: 0.5,
            /** @param {number} x @param {number} y */
            set(x, y) {
                this.x = x;
                this.y = y;
            },
        };
        /** @param {PointerEvent} event */
        const handlePointer = (event) => updatePointerTarget(event, target);
        const resetPointer = () => target.set(0.5, 0.5);
        window.addEventListener('pointermove', handlePointer, { passive: true });
        window.addEventListener('pointerdown', handlePointer, { passive: true });
        window.addEventListener('pointerup', handlePointer, { passive: true });
        window.addEventListener('pointercancel', resetPointer, { passive: true });
        window.addEventListener('pointerleave', resetPointer, { passive: true });
        window.addEventListener('blur', resetPointer);

        let ticking = false;
        const setSize = () => {
            updateCachedDimensions();
            canvas.width = Math.floor(cachedWidth * pixelRatio);
            canvas.height = Math.floor(cachedHeight * pixelRatio);
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.uniformMatrix4fv(
                uniforms.projection,
                false,
                perspective(cachedWidth / cachedHeight)
            );
            ticking = false;
        };
        const resize = () => {
            if (
                !ticking &&
                (window.innerWidth !== cachedWidth || window.innerHeight !== cachedHeight)
            ) {
                ticking = true;
                window.requestAnimationFrame(setSize);
            }
        };
        setSize();
        canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
        canvas.addEventListener('webglcontextrestored', () => {
            uniforms = setupRenderer(gl, data);
            setSize();
        });
        window.addEventListener('resize', resize, { passive: true });

        if (typeof window.ResizeObserver === 'function') {
            const observer = new window.ResizeObserver(resize);
            observer.observe(document.body);
        }

        const perfNow =
            window.performance && typeof window.performance.now === 'function'
                ? window.performance.now.bind(window.performance)
                : () => Date.now();
        let lastTime = perfNow();
        let rotationY = 0;
        let rotationZ = 0;

        /**
         * @param {number} now
         */
        const render = (now) => {
            const delta = now - lastTime;
            lastTime = now;
            const timeSeconds = now * 0.001;

            const lerpAlpha = clamp(1 - Math.exp(-POINTER_SMOOTHING * delta * 0.06), 0, 1);
            pointerX += (target.x - pointerX) * lerpAlpha;
            pointerY += (target.y - pointerY) * lerpAlpha;
            rotationY += delta * 0.00022;
            rotationZ += delta * 0.00011;
            updateView(
                view,
                Math.sin(timeSeconds * 0.1) * 1.6 + (pointerX - 0.5) * 1.4 * 1.8,
                (pointerY - 0.5) * 1.4 * 1.6,
                7.5 + Math.cos(timeSeconds * 0.08) * 0.6,
                rotationY,
                rotationZ
            );
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.uniformMatrix4fv(uniforms.view, false, view);
            gl.uniform1f(uniforms.time, timeSeconds);
            gl.uniform2f(uniforms.pointer, pointerX, pointerY);
            gl.drawArrays(gl.POINTS, 0, data.sizes.length);
            window.requestAnimationFrame(render);
        };

        window.requestAnimationFrame(render);
    }

    function checkWindowConditions() {
        if (typeof window === 'undefined') {
            return true;
        }
        return (
            prefersReducedMotion() ||
            window.innerWidth < MIN_VIEWPORT_WIDTH ||
            !window.WebGLRenderingContext
        );
    }

    function checkSaveData() {
        if (typeof navigator === 'undefined') {
            return false;
        }
        const nav = /** @type {Object & { connection?: { saveData?: boolean } }} */ (navigator);
        return !!(nav.connection && nav.connection.saveData);
    }

    /**
     * @param {string | null} forceMode
     * @param {boolean} forceEnabled
     * @returns {boolean}
     */
    function shouldSkipParticles(forceMode, forceEnabled) {
        if (forceEnabled) {
            return false;
        }

        if (checkWindowConditions() || checkSaveData()) {
            return true;
        }
        return false;
    }

    ready(() => {
        const forceMode = getForceMode();
        const forceEnabled =
            forceMode === 'on' ||
            forceMode === 'debug' ||
            forceMode === 'trace' ||
            forceMode === 'lite';

        if (shouldSkipParticles(forceMode, forceEnabled)) {
            return;
        }

        if (
            /** @type {Object & { __AmbientQuantumParticlesLoaded?: boolean }} */ (window)
                .__AmbientQuantumParticlesLoaded
        ) {
            return;
        }
        const context = createParticleContext(forceEnabled);
        if (!context) {
            return;
        }
        /** @type {Object & { __AmbientQuantumParticlesLoaded?: boolean }} */ (
            window
        ).__AmbientQuantumParticlesLoaded = true;

        initParticles(forceMode, context).catch((error) => {
            /** @type {Object & { __AmbientQuantumParticlesLoaded?: boolean }} */ (
                window
            ).__AmbientQuantumParticlesLoaded = false;
            if (
                typeof window !== 'undefined' &&
                window !== null &&
                window.console &&
                typeof window.console.error === 'function'
            ) {
                window.console.error('[ambient] particle backdrop failed to load', error);
            }
        });
    });

    function getExports() {
        return {
            ready,
            clamp,
            prefersReducedMotion,
            createParticleContext,
            isSearchParamAvailable,
            getForceMode,
            updateCachedDimensions,
            updatePointerTarget,
            createParticleSystem,
            initParticles,
            setupRenderer,
            getMultiplier,
            shouldSkipParticles,
            checkWindowConditions,
            checkSaveData,
            getWindowDim,
        };
    }

    if (typeof window !== 'undefined') {
        /** @type {Object & { __QuantumParticlesForTesting?: ReturnType<typeof getExports> }} */ (
            window
        ).__QuantumParticlesForTesting = getExports();
    }
    /* eslint-disable no-undef */
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = getExports();
    }
    /* eslint-enable no-undef */
})();
