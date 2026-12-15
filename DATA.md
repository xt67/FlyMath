# Data provenance and acknowledgements

FlyMath uses a subset of the **FlyWire Consortium** FAFB v783 public connectome under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). The data are for noncommercial use. Preserve attribution and identify changes when redistributing. See [FlyWire publication and citation guidelines](https://flywire.ai/guidelines). No endorsement is implied.

We thank the FlyWire Consortium, including the Princeton team for development and maintenance of FlyWire, the community of proofreaders and annotators and the team that acquired the original electron microscopy volume.

## Source and changes

The olfactory circuit was selected, thresholded and normalized by [krezio/fly-arithmetic](https://github.com/krezio/fly-arithmetic/tree/main/web/public/data). The upstream files are:

- net_flywire_N2000.bin, Git blob f1fa72b10cf40dcb1f061dc9a186681ab6dd7b04
- net_flywire_N2000.json, Git blob c4b918b2c70e96857e6936fc45095e799e360d3c

The bundled data/flywire.bin contains the original CSR bytes. The file data/positions.json retains the projected coordinates from the metadata. The signed model weights are derived from synapse counts. They do not measure electrical strengths. The optional control shuffles connection targets at runtime. The archived data/benchmark.json records results from the previous implementation for comparison. The learner never reads this file.

## References

- Dorkenwald et al. (2024). [Neuronal wiring diagram of an adult brain](https://doi.org/10.1038/s41586-024-07558-y). Nature.
- Schlegel et al. (2024). [Whole-brain annotation and multi-connectome cell typing of Drosophila](https://doi.org/10.1038/s41586-024-07686-5). Nature.
- Zheng et al. (2018). [A complete electron microscopy volume of the brain of adult Drosophila melanogaster](https://doi.org/10.1016/j.cell.2018.06.019). Cell.
- Shiu et al. (2024). [A Drosophila computational brain model reveals sensorimotor processing](https://doi.org/10.1038/s41586-024-07763-9). Nature. [Connectivity tables](https://github.com/philshiu/Drosophila_brain_model).
- [FlyWire neuron annotations](https://github.com/flyconnectome/flywire_annotations).

The MIT license covers FlyMath code. The FlyWire data license is separate.

