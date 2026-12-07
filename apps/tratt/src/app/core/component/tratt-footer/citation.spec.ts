import { formatCitation } from './citation';

describe('formatCitation', () => {
  it('formats a Zenodo record as APA', () => {
    expect(
      formatCitation({
        doi: '10.5281/zenodo.1',
        metadata: {
          title: 'T',
          version: '2',
          publication_date: '2026-01-02',
          creators: [{ name: 'Nylén, Fredrik' }, { name: 'von Boer, Johan' }],
        },
      }),
    ).toBe(
      'Nylén, F., & von Boer, J. (2026). T (Version 2) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.1',
    );
  });

  it('rejects an incomplete record', () => {
    expect(formatCitation({ status: 404 })).toBeUndefined();
  });
});
