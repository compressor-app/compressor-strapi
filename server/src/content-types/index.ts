/**
 * One row per processed file of the media library. It is kept apart from the
 * files so that nothing is added to what the upload API returns.
 */
const record = {
  schema: {
    kind: 'collectionType',
    collectionName: 'compressor_files',
    info: { singularName: 'record', pluralName: 'records', displayName: 'Compressor record' },
    options: { draftAndPublish: false },
    pluginOptions: {
      'content-manager': { visible: false },
      'content-type-builder': { visible: false },
    },
    attributes: {
      fileDocumentId: { type: 'string', required: true, unique: true },
      status: { type: 'string', required: true },
      originalSize: { type: 'biginteger' },
      compressedSize: { type: 'biginteger' },
      totalBytes: { type: 'biginteger' },
      savedBytes: { type: 'biginteger' },
      files: { type: 'integer' },
      error: { type: 'text' },
      compressedAt: { type: 'datetime' },
    },
  },
};

export default { record };
