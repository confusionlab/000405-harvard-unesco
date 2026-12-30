// The STEM topics. Each is a procedural rule; kinds name the topics they are built with.
export const topics = [
  { id: 'branching', name: 'Branching' },
  { id: 'flocking', name: 'Flocking' },
  { id: 'entropy', name: 'Entropy' },
  { id: 'golden-angle', name: 'Golden angle' },
  { id: 'spiral', name: 'Spiral growth' },
  { id: 'waves', name: 'Waves' },
  { id: 'flow', name: 'Flow and turbulence' },
  { id: 'orbits', name: 'Gravity and orbits' },
  { id: 'erosion', name: 'Erosion' },
  { id: 'cells', name: 'Cells' },
  { id: 'patterns', name: 'Animal patterns' },
  { id: 'crystals', name: 'Crystals' },
  { id: 'synchrony', name: 'Synchrony' },
] as const
export type TopicId = (typeof topics)[number]['id']
export const topicName = (id: string) => topics.find((t) => t.id === id)?.name ?? id
