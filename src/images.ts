// Homepage photographs. Replace a file in public/images or change its entry here.
const photo = (name: string, alt: string) => ({ src: `/images/${name}.jpg`, alt });
export const homeImages = {
  heroHandover: photo('hero-handover', 'Packaged laundry being handed to a customer across the counter'),
  heroTowels: photo('hero-towels', 'Hands folding white towels beside stacked linen'),
  heroWasher: photo('hero-washer', 'Clothes being loaded into a washing machine'),
  heroBedding: photo('hero-bedding', 'White bedding being lifted from a commercial machine'),
  washFold: photo('card-towels', 'Folded towels and a laundry basket'),
  washIron: photo('card-sorting', 'Clothes being sorted from a basket into a washer'),
  delivery: photo('card-packages', 'Wrapped stacks of clean laundry ready to go'),
  about: photo('about-machines', 'A row of front-loading laundry machines'),
};
