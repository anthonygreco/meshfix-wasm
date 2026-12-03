// Native ASan/UBSan harness (build.sh): load, analysis, the site repair path, then export
// to STL, OBJ and PLY and reload + repair each. Any sanitizer report fails sweep.sh.
#include CORE
#include <cstdlib>
// Site path plus export/reload in every format, under ASan/UBSan.
int main(int argc, char** argv) {
    MeshAnalyzer a; if (!a.loadFromFile(argv[1])) { printf("noload\n"); return 0; }
    a.getAnalysis(); a.describeHoles();
    a.weldVertices(1e-6f); a.splitVertices(); a.fillHoles(100); a.removeDegenerates(1e-10f); a.fixNormals();
    auto x = a.getAnalysis(); a.describeHoles();
    const char* outs[] = {"/tmp/asan-o.stl", "/tmp/asan-o.obj", "/tmp/asan-o.ply"};
    for (auto o : outs) {
        std::string p = std::string(o); p.insert(p.size() - 4, std::to_string(getpid()));
        a.exportMesh(p);
        MeshAnalyzer b; b.loadFromFile(p); b.getAnalysis();
        b.weldVertices(1e-6f); b.splitVertices(); b.fillHoles(100); b.removeDegenerates(1e-10f); b.fixNormals(); b.getAnalysis();
        unlink(p.c_str());
    }
    printf("ok faces=%d\n", x.faceCount);
    return 0;
}
