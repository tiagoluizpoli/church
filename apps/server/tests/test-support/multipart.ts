interface MultipartFileInput {
  field: string;
  /** A text part named `note`, sent before the file. */
  textBefore?: string;
  filename: string;
  contentType: string;
  bytes: Uint8Array;
}

/** A one-file `multipart/form-data` body for `app.inject`, with an optional text part first. */
export function multipartFile({
  field,
  textBefore,
  filename,
  contentType,
  bytes,
}: MultipartFileInput) {
  const boundary = '----church-test-boundary';
  const text =
    textBefore === undefined
      ? ''
      : `--${boundary}\r\nContent-Disposition: form-data; name="note"\r\n\r\n${textBefore}\r\n`;
  const payload = Buffer.concat([
    Buffer.from(text),
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
    ),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return {
    payload,
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}
