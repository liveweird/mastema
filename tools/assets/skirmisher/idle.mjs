// Add a low guard for the skirmisher. These are local quaternion offsets in the
// space of the parent joint, calibrated for the forward lean in the look. Keep
// the breathing motion, but drop the elbows and turn the knife out at the knee.
const guard = {
  'upperarm.l': [-0.287, -0.35719, -0.0956, 0.88369],
  'lowerarm.l': [0.02054, -0.03459, 0.29654, 0.95417],
  'wrist.l': [0.07335, 0.22996, -0.0841, 0.96678],
  'upperarm.r': [-0.2857, 0.29559, 0.0842, 0.9077],
  'lowerarm.r': [0.01069, 0.02044, -0.32053, 0.94696],
  'wrist.r': [0.05779, 0.22595, -0.26923, 0.93441],
  // Spread the knees, then turn the shins back in and keep both soles flat.
  'upperleg.l': [-0.13007, -0.01732, 0.12827, 0.98302],
  'lowerleg.l': [0.15672, -0.03948, 0.09503, 0.98227],
  'foot.l': [-0.03902, 0.06466, 0.02245, 0.99689],
  'upperleg.r': [-0.05803, -0.01945, -0.19762, 0.97837],
  'lowerleg.r': [0.08354, 0.0405, -0.0653, 0.99354],
  'foot.r': [-0.00444, -0.11042, -0.08067, 0.9906],
};

function compose([a, b, c, d], [x, y, z, w]) {
  const q = [
    d * x + a * w + b * z - c * y,
    d * y - a * z + b * w + c * x,
    d * z + a * y - b * x + c * w,
    d * w - a * x - b * y - c * z,
  ];
  const length = Math.hypot(...q);
  return q.map((value) => value / length);
}

// Keep the original Idle intact in the source alongside the other 75 clips.
export function lowGuard(document) {
  const idle = document
    .getRoot()
    .listAnimations()
    .find((clip) => clip.getName() === 'Idle');
  const ready = document.createAnimation('Skirmisher_Idle');
  for (const channel of idle.listChannels()) {
    const sampler = channel.getSampler().clone();
    const name = channel.getTargetNode().getName();
    const offset = channel.getTargetPath() === 'rotation' && guard[name];
    const pelvis = name === 'hips' && channel.getTargetPath() === 'translation';
    if (offset || pelvis) {
      const keys = sampler.getOutput().clone();
      keys.setArray(keys.getArray().slice());
      for (let i = 0; i < keys.getCount(); i++) {
        const key = keys.getElement(i, []);
        // The wider stance shortens the vertical reach of the unstretched legs.
        if (pelvis) key[1] -= 0.033;
        keys.setElement(i, offset ? compose(offset, key) : key);
      }
      sampler.setOutput(keys);
    }
    ready.addSampler(sampler).addChannel(channel.clone().setSampler(sampler));
  }
}
