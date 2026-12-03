// Low-iron clear glazing. These are neutral studio reflections in display space.
// The transmitted color comes from the actual interior and stairs behind each pane.
window.liftGlass = (() => {
  const color = Object.freeze([248, 248, 247]);
  const normal = ((1.52 - 1) / (1.52 + 1)) ** 2;
  const maximum = 0.52;
  function opacity(cosine) {
    const angle = 1 - Math.min(1, Math.abs(cosine));
    return Math.min(maximum, normal + (1 - normal) * angle ** 5);
  }
  const shader = `
    vec4 liftReflection(float cosine) {
      float f = pow(1.0 - clamp(abs(cosine), 0.0, 1.0), 5.0);
      return vec4(vec3(${color.map(c => (c / 255).toFixed(6)).join(', ')}),
                  min(${maximum}, mix(${normal.toFixed(8)}, 1.0, f)));
    }`;
  return Object.freeze({color, opacity, shader});
})();
