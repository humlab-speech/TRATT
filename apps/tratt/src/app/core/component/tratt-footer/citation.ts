export const ZENODO_LATEST =
  'https://zenodo.org/api/records/24843191/versions/latest';

// Shown until Zenodo answers, and if it never does.
export const FALLBACK_CITATION =
  'Nylén, F., von Boer, J., & Skotare, T. (2026). humlab-speech/TRATT: Tratt version 3.4.0 (Version humlab-3.4.0) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.24843191';

/** APA software citation from a Zenodo record, undefined if fields are missing. */
export function formatCitation(record: any): string | undefined {
  const m = record?.metadata;
  const doi = record?.doi ?? m?.doi;
  if (!m?.title || !m.publication_date || !m.creators?.length || !doi) {
    return undefined;
  }
  const names: string[] = m.creators.map(({ name }: { name: string }) => {
    const [family, given] = name.split(', ');
    return given
      ? `${family}, ${given
          .split(' ')
          .map((part) => `${part[0]}.`)
          .join(' ')}`
      : family;
  });
  const last = names.pop();
  const authors = names.length ? `${names.join(', ')}, & ${last}` : last;
  const version = m.version ? ` (Version ${m.version})` : '';
  return `${authors} (${m.publication_date.slice(0, 4)}). ${m.title}${version} [Computer software]. Zenodo. https://doi.org/${doi}`;
}
