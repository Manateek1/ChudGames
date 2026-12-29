import * as T from "three";

// One small, reprojected reflection of the shoreline and large hulls. It is
// refreshed less frequently than the camera and never renders its own shadows.
export function reflections() {
  const eye = new T.PerspectiveCamera();
  eye.layers.set(1);
  eye.up.set(0, -1, 0);
  const target = new T.WebGLRenderTarget(1, 1);
  const viewProjection = new T.Matrix4(),
    q = new T.Vector4(),
    clip = new T.Vector4();
  const forward = new T.Vector3(),
    plane = new T.Plane(),
    normal = new T.Vector3(0, 1, 0);
  const uniforms = {
    reflected: { value: target.texture },
    reflectionVP: { value: viewProjection },
    hasReflection: { value: false },
  };
  let skip = 0;
  return {
    uniforms,
    resize(tier: number, aspect: number) {
      const h = [1, 1, 256, 416][tier];
      target.setSize(Math.max(1, Math.round(h * Math.min(aspect, 2.3))), h);
      skip = 0;
    },
    render(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera, tier: number) {
      const enabled =
        tier >= 2 && camera.position.y > 0.48 && camera.position.y < 27 && camera.position.x > -23;
      uniforms.hasReflection.value = enabled;
      if (!enabled) {
        skip = 0;
        return;
      }
      if (skip-- > 0) return;
      skip = tier === 3 ? 1 : 2;
      eye.position.copy(camera.position);
      eye.position.y *= -1;
      camera.getWorldDirection(forward);
      forward.y *= -1;
      eye.lookAt(forward.add(eye.position));
      eye.updateMatrixWorld();
      eye.projectionMatrix.copy(camera.projectionMatrix);
      // Make the water plane the near clipping plane of the mirrored frustum.
      plane.set(normal, 0).applyMatrix4(eye.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const e = eye.projectionMatrix.elements;
      q.set(Math.sign(clip.x) / e[0], Math.sign(clip.y) / e[5], -1, (1 + e[10]) / e[14]);
      const k = clip.dot(q);
      if (k < 0.0001) {
        uniforms.hasReflection.value = false;
        skip = 0;
        return;
      }
      clip.multiplyScalar(2 / k);
      e[2] = clip.x;
      e[6] = clip.y;
      e[10] = clip.z + 1;
      e[14] = clip.w;
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      viewProjection.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
      const previous = renderer.getRenderTarget(),
        shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, eye);
      renderer.setRenderTarget(previous);
      renderer.shadowMap.autoUpdate = shadows;
    },
    dispose() {
      target.dispose();
    },
  };
}
