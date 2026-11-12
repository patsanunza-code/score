export const bus = {
  render() {},
  go(hash) {
    if (location.hash === hash) bus.render();
    else location.hash = hash;
  },
};
