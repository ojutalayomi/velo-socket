import { S3Client, PutObjectCommand, DeleteObjectCommand, CopyObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import multer from 'multer';
import multerS3 from 'multer-s3';

// Initialize the S3 client
const s3Client = new S3Client({
  region: 'us-east-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESSKEY || '',
    secretAccessKey: process.env.AWS_SECRETKEY || '',
  },
});

// Function to upload a file to S3
/**
 * Uploads a file to S3
 * @param BUCKET_NAME - The name of the S3 bucket
 * @param file - The file to upload
 * @param fileKey - The key of the file
 * @param contentType - The content type of the file
 * @returns The URL of the uploaded file
 */
export async function uploadFileToS3(
  BUCKET_NAME: string,
  file: Buffer,
  fileKey: string,
  contentType: string,
  options: { noStore?: boolean } = {}
) {
  const params = {
    Bucket: BUCKET_NAME,
    Key: fileKey,
    Body: file,
    ContentType: contentType,
    // View once files must never be kept by a browser or CDN cache.
    ...(options.noStore ? { CacheControl: 'no-store' } : {}),
  };

  const command = new PutObjectCommand(params);
  await s3Client.send(command);

  return `https://${params.Bucket}.s3.amazonaws.com/${params.Key}`;
}

/**
 * Copies an object within a bucket, so a forwarded attachment owns its file and survives the
 * original being deleted.
 * @returns The URL of the copy
 */
export async function copyFileInS3(BUCKET_NAME: string, sourceKey: string, destKey: string) {
  const encodedSource = sourceKey.split('/').map(encodeURIComponent).join('/');
  await s3Client.send(new CopyObjectCommand({
    Bucket: BUCKET_NAME,
    Key: destKey,
    CopySource: `${BUCKET_NAME}/${encodedSource}`,
  }));
  return `https://${BUCKET_NAME}.s3.amazonaws.com/${destKey}`;
}

/**
 * Deletes one or more files from S3
 * @param BUCKET_NAME - The name of the S3 bucket
 * @param fileKeys - The keys of the files to delete
 */
export async function deleteFileFromS3(BUCKET_NAME: string, fileKeys: string[]) {
  for (const fileKey of fileKeys) {
  const input = {
    Bucket: BUCKET_NAME,
    Key: fileKey
    };
    const command = new DeleteObjectCommand(input);
    await s3Client.send(command);
  }
}

/**
 * Multer storage for S3
 * @returns The multer storage for S3
 */
const postUpload = multer({
  storage: multerS3({
    s3: s3Client,
    bucket: 'post-s',
    metadata: function (req, file, cb) {
      cb(null, { fieldName: file.fieldname });
    },
    key: function (req, file, cb) {
      const filename = '';
      cb(null, filename);
    }
  })
});

/**
 * A link that opens one object for a short time only.
 * @param seconds - How long the link works
 */
export async function presignGetUrl(BUCKET_NAME: string, fileKey: string, seconds: number) {
  return getSignedUrl(
    s3Client,
    new GetObjectCommand({ Bucket: BUCKET_NAME, Key: fileKey, ResponseCacheControl: 'no-store' }),
    { expiresIn: seconds }
  );
}

/**
 * A read link for a chat file. Unlike `presignGetUrl` the signing time is fixed by the caller,
 * so everyone who asks within the same window gets the identical link (browsers and the media
 * cache can reuse it) and no per-request state is needed.
 */
export async function presignChatFileUrl(BUCKET_NAME: string, fileKey: string, signingDate: Date, expiresIn: number) {
  return getSignedUrl(
    s3Client,
    new GetObjectCommand({ Bucket: BUCKET_NAME, Key: fileKey }),
    { expiresIn, signingDate }
  );
}

/** The object itself, as a stream, for files that are only ever served through this server. */
export async function getObjectStream(BUCKET_NAME: string, fileKey: string) {
  const out = await s3Client.send(new GetObjectCommand({ Bucket: BUCKET_NAME, Key: fileKey }));
  return { body: out.Body as NodeJS.ReadableStream | undefined, contentLength: out.ContentLength, contentType: out.ContentType };
}
