// Homepage slider photos. Replace a file in public/images to change one; it is shown uncropped.
const photo = (name: string, alt: string) => ({ src: `/images/photo-${name}.jpg`, alt });
export const homeImages = {
  handover: photo('handover', 'MGT team member handing packaged laundry to two customers'),
  washing: photo('washing', 'MGT team member loading clothes into a washing machine'),
  bedding: photo('bedding', 'MGT team member lifting white bedding from a commercial machine'),
};
