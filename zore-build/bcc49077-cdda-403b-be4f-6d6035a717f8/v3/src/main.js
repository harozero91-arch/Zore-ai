window.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('renderCanvas');
    const fallbackMessage = document.getElementById('fallback-message');

    // Pemeriksaan dukungan WebGL
    const engineOptions = { preserveDrawingBuffer: true, stencil: true };
    let engine;

    try {
        engine = new BABYLON.Engine(canvas, true, engineOptions);
    } catch (e) {
        console.error('Inisialisasi engine gagal:', e);
    }

    if (!engine || !BABYLON.Engine.isSupported()) {
        if (fallbackMessage) {
            fallbackMessage.style.display = 'block';
        }
        return;
    }

    // Pembuatan Scene
    const createScene = function () {
        const scene = new BABYLON.Scene(engine);
        scene.clearColor = new BABYLON.Color4(0.08, 0.09, 0.11, 1.0);

        // Kamera ArcRotate
        const camera = new BABYLON.ArcRotateCamera(
            'camera1',
            -Math.PI / 2,
            Math.PI / 3,
            12,
            new BABYLON.Vector3(0, 1, 0),
            scene
        );
        camera.attachControl(canvas, true);
        camera.lowerRadiusLimit = 4;
        camera.upperRadiusLimit = 30;
        camera.wheelPrecision = 50;

        // Pencahayaan Hemispheric
        const light = new BABYLON.HemisphericLight(
            'light1',
            new BABYLON.Vector3(0, 1, 0),
            scene
        );
        light.intensity = 0.8;
        light.groundColor = new BABYLON.Color3(0.2, 0.2, 0.3);

        // Lampu sorot tambahan untuk efek specular
        const pointLight = new BABYLON.PointLight(
            'pointLight',
            new BABYLON.Vector3(5, 8, 5),
            scene
        );
        pointLight.intensity = 0.6;

        // Ground / Lantai Grid
        const ground = BABYLON.MeshBuilder.CreateGround(
            'ground',
            { width: 15, height: 15 },
            scene
        );
        const groundMat = new BABYLON.StandardMaterial('groundMat', scene);
        groundMat.diffuseColor = new BABYLON.Color3(0.15, 0.17, 0.2);
        groundMat.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05);
        groundMat.wireframe = false;
        ground.material = groundMat;

        // Obyek 3D 1: Kubus PBR (Logam)
        const box = BABYLON.MeshBuilder.CreateBox('pbrBox', { size: 1.5 }, scene);
        box.position = new BABYLON.Vector3(-3, 1.0, 0);
        const pbrBoxMat = new BABYLON.PBRMaterial('pbrBoxMat', scene);
        pbrBoxMat.metallic = 0.9;
        pbrBoxMat.roughness = 0.15;
        pbrBoxMat.albedoColor = new BABYLON.Color3(0.8, 0.2, 0.2);
        box.material = pbrBoxMat;

        // Obyek 3D 2: Bola PBR (Kaca/Reflektif)
        const sphere = BABYLON.MeshBuilder.CreateSphere(
            'pbrSphere',
            { diameter: 1.8, segments: 32 },
            scene
        );
        sphere.position = new BABYLON.Vector3(0, 1.0, 0);
        const pbrSphereMat = new BABYLON.PBRMaterial('pbrSphereMat', scene);
        pbrSphereMat.metallic = 0.05;
        pbrSphereMat.roughness = 0.05;
        pbrSphereMat.subSurface.isRefractionEnabled = true;
        pbrSphereMat.albedoColor = new BABYLON.Color3(0.2, 0.6, 0.9);
        sphere.material = pbrSphereMat;

        // Obyek 3D 3: Torus Standar
        const torus = BABYLON.MeshBuilder.CreateTorus(
            'stdTorus',
            { diameter: 1.6, thickness: 0.5, tessellation: 32 },
            scene
        );
        torus.position = new BABYLON.Vector3(3, 1.0, 0);
        const stdTorusMat = new BABYLON.StandardMaterial('stdTorusMat', scene);
        stdTorusMat.diffuseColor = new BABYLON.Color3(0.2, 0.8, 0.3);
        stdTorusMat.specularColor = new BABYLON.Color3(0.6, 0.6, 0.6);
        stdTorusMat.specularPower = 32;
        torus.material = stdTorusMat;

        // Animasi Gerakan Sederhana menggunakan scene.onBeforeRenderObservable
        let alpha = 0;
        scene.onBeforeRenderObservable.add(() => {
            alpha += engine.getDeltaTime() * 0.001;

            // Kubus berputar pada sumbu Y dan X
            box.rotation.y = alpha;
            box.rotation.x = alpha * 0.5;

            // Bola melayang naik-turun sinusoidal
            sphere.position.y = 1.0 + Math.sin(alpha * 2) * 0.4;
            sphere.rotation.y = -alpha * 0.7;

            // Torus berputar pada sumbu Z dan Y
            torus.rotation.z = alpha;
            torus.rotation.y = alpha * 0.8;
        });

        return scene;
    };

    const scene = createScene();

    // Render loop
    engine.runRenderLoop(function () {
        scene.render();
    });

    // Penanganan Resize Canvas Responsif
    window.addEventListener('resize', function () {
        engine.resize();
    });
});