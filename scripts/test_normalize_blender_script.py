import unittest
from scripts.normalize_blender_script import normalize_blender_source


class BlenderScriptNormalizationTests(unittest.TestCase):
    def test_scene_fps_is_moved_to_render_settings(self):
        result, counts = normalize_blender_source("scene.fps = 24\\n")
        self.assertEqual(result, "scene.render.fps = 24\\n")
        self.assertEqual(counts["fps_properties_fixed"], 1)

    def test_context_scene_fps_is_moved_to_render_settings(self):
        result, counts = normalize_blender_source("bpy.context.scene.fps = 30\\n")
        self.assertEqual(result, "bpy.context.scene.render.fps = 30\\n")
        self.assertEqual(counts["fps_properties_fixed"], 1)

    def test_existing_render_fps_is_not_double_rewritten(self):
        result, counts = normalize_blender_source("scene.render.fps = 24\\n")
        self.assertEqual(result, "scene.render.fps = 24\\n")
        self.assertEqual(counts["fps_properties_fixed"], 0)

    def test_cycles_property_is_renamed(self):
        result, counts = normalize_blender_source("scene.cycles.adaptive_sampling = True\\n")
        self.assertIn("scene.cycles.use_adaptive_sampling = True", result)
        self.assertEqual(counts["adaptive_sampling_renamed"], 1)

    def test_hosted_runner_gpu_is_forced_to_cpu(self):
        result, counts = normalize_blender_source("scene.cycles.device = 'GPU'\\n")
        self.assertIn("scene.cycles.device = 'CPU'", result)
        self.assertEqual(counts["gpu_to_cpu_overrides"], 1)

    def test_invalid_python_is_rejected(self):
        with self.assertRaises(SyntaxError):
            normalize_blender_source("if True print('broken')")


if __name__ == "__main__":
    unittest.main()
