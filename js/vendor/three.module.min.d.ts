// Type-only declaration shim for the vendored Three.js module
// (`three.module.min.js`, third-party and excluded from checking). TypeScript
// resolves `../vendor/three.module.min.js` imports to this file, so the
// minified implementation never enters the `tsc --checkJs` program. Scoped to
// the API surface used by first-party code. Never shipped — consumed by
// `tsc --checkJs` only; the implementation in `three.module.min.js` is
// unchanged.

export class Vector2 {
    constructor(x?: number, y?: number);
    x: number;
    y: number;
    set(x: number, y: number): this;
    clone(): Vector2;
    copy(source: Vector2): this;
    lerp(target: Vector2, alpha: number): this;
}

export class Vector3 {
    constructor(x?: number, y?: number, z?: number);
    x: number;
    y: number;
    z: number;
    set(x: number, y: number, z: number): this;
}

export class Euler {
    constructor(x?: number, y?: number, z?: number);
    x: number;
    y: number;
    z: number;
}

export class BufferAttribute {
    constructor(array: ArrayLike<number>, itemSize: number);
}

export class BufferGeometry {
    setAttribute(name: string, attribute: BufferAttribute): this;
    computeBoundingSphere(): void;
}

export class Material {}

interface UniformMap {
    [uniform: string]: { value: unknown };
}

export class ShaderMaterial<TUniforms extends UniformMap = UniformMap> extends Material {
    uniforms: TUniforms;
    constructor(parameters?: {
        uniforms?: TUniforms;
        vertexShader?: string;
        fragmentShader?: string;
        transparent?: boolean;
        depthWrite?: boolean;
        blending?: number;
    });
}

export class Object3D {
    position: Vector3;
    rotation: Euler;
    add(object: Object3D): this;
}

export class Scene extends Object3D {}

export class Camera extends Object3D {
    lookAt(x: number, y: number, z: number): void;
}

export class PerspectiveCamera extends Camera {
    constructor(fov?: number, aspect?: number, near?: number, far?: number);
    aspect: number;
    updateProjectionMatrix(): void;
}

export class Points extends Object3D {
    constructor(geometry?: BufferGeometry, material?: Material);
    geometry: BufferGeometry;
    material: Material;
    frustumCulled: boolean;
}

export const AdditiveBlending: number;

export class WebGLRenderer {
    constructor(parameters?: { antialias?: boolean; alpha?: boolean });
    domElement: HTMLCanvasElement;
    setPixelRatio(value: number): void;
    setClearColor(color: number, alpha?: number): void;
    setSize(width: number, height: number, updateStyle?: boolean): void;
    render(scene: Scene, camera: Camera): void;
}
