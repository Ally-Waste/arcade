// Loaded by the pinned glTF Transform CLI, including when invoked through npx.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.argv[1]);
// Use the CLI's ESM package instances; mixing CJS/ESM breaks skin transforms.
const esm = (name) => import(pathToFileURL(require.resolve(name).replace(/\.cjs$/, '.js')).href);
const { reorder, quantize } = await esm('@gltf-transform/functions');
const { EXTMeshoptCompression } = await esm('@gltf-transform/extensions');
const { MeshoptEncoder } = await esm('meshoptimizer');
export default {
  async onProgramReady({ program, io, Session }) {
    await MeshoptEncoder.ready;
    program.command('ally-meshopt', 'Compress the valet while preserving repeating UVs')
      .argument('<input>', 'Input GLB')
      .argument('<output>', 'Output GLB')
      .action(({ args, logger }) => Session.create(io, logger, args.input, args.output).transform(
        reorder({ encoder: MeshoptEncoder, target: 'size' }),
        quantize({
          pattern: /^(POSITION|JOINTS|WEIGHTS|COLOR)(_\d+)?$/,
          patternTargets: /^(POSITION|NORMAL|TANGENT)(_\d+)?$/,
          quantizeNormal: 8,
        }),
        async (document) => {
          document.createExtension(EXTMeshoptCompression).setRequired(true)
            .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
        },
      ));
  },
};
