"""Read one transmission part or fluid-domain STEP, per assembly_format.md §2."""

from __future__ import annotations

from io import BytesIO
from math import isfinite, isclose
from pathlib import Path
import re

import cadquery as cq
from OCP import (
    StepBasic as basic,
    StepGeom as geom,
    StepRepr as rep,
    StepShape as shape,
    StepVisual as visual,
)
from OCP.APIHeaderSection import APIHeaderSection_MakeHeader
from OCP.BRep import BRep_Tool
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps
from OCP.IFSelect import IFSelect_RetDone
from OCP.STEPControl import STEPControl_Reader
from OCP.TColStd import TColStd_SequenceOfAsciiString
from OCP.UnitsMethods import UnitsMethods, UnitsMethods_LengthUnit


_AP214 = {"AUTOMOTIVE_DESIGN", "AUTOMOTIVE_DESIGN_CC2"}
_AP242 = {
    "AP242_MANAGED_MODEL_BASED_3D_ENGINEERING",
    "AP242_MANAGED_MODEL_BASED_3D_ENGINEERING_MIM",
    "AP242_MANAGED_MODEL_BASED_3D_ENGINEERING_MIM_LF",
}
_LOOSE = (
    geom.StepGeom_Point,
    geom.StepGeom_Curve,
    geom.StepGeom_Surface,
    shape.StepShape_TopologicalRepresentationItem,
    shape.StepShape_GeometricSet,
    shape.StepShape_SurfaceModel,
)
_GEOMETRY = (*_LOOSE, shape.StepShape_SolidModel)
_STYLE = (visual.StepVisual_StyledItem, visual.StepVisual_PresentationLayerAssignment)
_LENGTH = (basic.StepBasic_SiUnitAndLengthUnit, basic.StepBasic_ConversionBasedUnitAndLengthUnit)
_PREFIXES = {
    getattr(basic.StepBasic_SiPrefix, "StepBasic_sp" + name): 10.0 ** (power + 3)
    for name, power in (
        ("Atto", -18),
        ("Femto", -15),
        ("Pico", -12),
        ("Nano", -9),
        ("Micro", -6),
        ("Milli", -3),
        ("Centi", -2),
        ("Deci", -1),
        ("Deca", 1),
        ("Hecto", 2),
        ("Kilo", 3),
        ("Mega", 6),
        ("Giga", 9),
        ("Tera", 12),
        ("Peta", 15),
        ("Exa", 18),
    )
}


def _schema(model):
    # OCP parses the actual FILE_SCHEMA, independent of names, comments and semicolons.
    header = APIHeaderSection_MakeHeader(model)
    if not header.HasFs() or not header.NbSchemaIdentifiers():
        raise ValueError("Missing STEP FILE_SCHEMA")
    for index in range(1, header.NbSchemaIdentifiers() + 1):
        label = header.SchemaIdentifiersValue(index).ToCString().strip().upper()
        name, brace, oid = label.partition("{")
        name = name.rstrip()
        if name not in _AP214 | _AP242:
            raise ValueError("Expected a STEP AP214 or AP242 FILE_SCHEMA")
        if brace:
            # OCCT AP242DIS writes ISO part 442. AP214CD includes a negative draft number.
            tokens = oid[:-1].split()
            parts = {"214"} if name in _AP214 else {"242", "442"}
            if (
                not oid.endswith("}")
                or len(tokens) < 4
                or tokens[2] != "10303"
                or tokens[3] not in parts
                or not all(s.removeprefix("-").isdigit() for s in tokens)
            ):
                raise ValueError("Inconsistent STEP FILE_SCHEMA identifier")


def _millimetres(unit):
    """Check physical scale, including a conversion-based unit merely named 'mm'."""
    scale = 1.0
    seen = set()
    while isinstance(unit, basic.StepBasic_ConversionBasedUnitAndLengthUnit):
        if unit in seen:
            raise ValueError("Circular STEP length conversion")
        seen.add(unit)
        conversion = unit.ConversionFactor()
        scalar = conversion.ValueComponent()
        if not isfinite(scalar) or scalar <= 0:
            raise ValueError("Invalid STEP length conversion")
        scale *= scalar
        unit = conversion.UnitComponent().NamedUnit()
    if not isinstance(unit, basic.StepBasic_SiUnitAndLengthUnit) or (
        unit.Name() != basic.StepBasic_SiUnitName.StepBasic_sunMetre
    ):
        raise ValueError("STEP length unit cannot be established")
    scale *= _PREFIXES[unit.Prefix()] if unit.HasPrefix() else 1000.0
    if not isclose(scale, 1, rel_tol=1e-12):
        raise ValueError("STEP length scale must be one millimetre")


def _metadata(reader):
    model = reader.StepModel()
    _schema(model)
    if model.GlobalCheck().NbFails():
        raise ValueError("STEP contains unresolved references or incomplete records")
    # Standalone items outside a transferable product are omitted by TransferRoots.
    # Placement axes, their dependent points, and styled shape references are normal.
    roots = reader.WS().Graph().RootEntities()
    while roots.More():
        root = roots.Value()
        if isinstance(root, _GEOMETRY):
            raise ValueError("Independent STEP geometry outside the product")
        roots.Next()

    declared = [TColStd_SequenceOfAsciiString() for _ in range(3)]
    reader.FileUnits(*declared)
    lengths = declared[0]
    # A conversion-based unit can carry a local label. Reject conflicting
    # standard names and establish the actual scale from each unit below.
    if not lengths.Length():
        raise ValueError("Missing STEP representation length unit")
    for k in range(1, lengths.Length() + 1):
        label = lengths.Value(k).ToCString().strip()
        # STEPControl writes the full name INCH, UnitsMethods expects IN.
        unit = UnitsMethods.LengthUnitFromString_s("in" if label.lower() == "inch" else label, False)
        if unit not in (UnitsMethods_LengthUnit.UnitsMethods_LengthUnit_Undefined,
                        UnitsMethods_LengthUnit.UnitsMethods_LengthUnit_Millimeter):
            raise ValueError("STEP representation length unit contradicts millimetres")

    measures, factors, solids, styles = set(), set(), set(), set()
    for i in range(1, model.NbEntities() + 1):
        entity = model.Value(i)
        if model.IsErrorEntity(i) and isinstance(
            entity,
            (
                geom.StepGeom_GeometricRepresentationItem,
                shape.StepShape_TopologicalRepresentationItem,
                basic.StepBasic_NamedUnit,
                basic.StepBasic_MeasureWithUnit,
                rep.StepRepr_RepresentationContext,
                rep.StepRepr_Representation,
            ),
        ):
            raise ValueError("Invalid STEP geometry or unit record")
        if isinstance(entity, rep.StepRepr_Representation):
            context = entity.ContextOfItems()
            has_length = False
            if hasattr(context, "NbUnits"):
                for j in range(1, context.NbUnits() + 1):
                    unit = context.UnitsValue(j)
                    if isinstance(unit, _LENGTH):
                        _millimetres(unit)
                        has_length = True
            if isinstance(entity, shape.StepShape_ShapeRepresentation) or (
                type(entity) is rep.StepRepr_Representation
            ):
                # Do not scan PCURVE definitional representations as free geometry.
                for j in range(1, entity.NbItems() + 1):
                    item = entity.ItemsValue(j)
                    if item is None:
                        raise ValueError("Unresolved STEP representation item")
                    if isinstance(item, _LOOSE):
                        raise ValueError(
                            "Independent point, curve or surface in STEP representation"
                        )
                    if isinstance(item, shape.StepShape_SolidModel):
                        if not has_length:
                            raise ValueError("Missing STEP solid length unit")
                        solids.add(item)
        elif isinstance(entity, _STYLE):
            styles.add(i)
        elif isinstance(entity, basic.StepBasic_MeasureWithUnit):
            measures.add(entity)
        elif isinstance(entity, basic.StepBasic_ConversionBasedUnit):
            factors.add(entity.ConversionFactor())
        elif isinstance(entity, geom.StepGeom_Direction):
            direction = [
                entity.DirectionRatiosValue(k) for k in range(1, entity.NbDirectionRatios() + 1)
            ]
            if not any(direction) or not all(map(isfinite, direction)):
                raise ValueError("STEP direction must be nonzero and finite")
        elif isinstance(entity, basic.StepBasic_ApplicationProtocolDefinition):
            protocol = entity.ApplicationInterpretedModelSchemaName().ToCString().strip().upper()
            if protocol == "CONFIG_CONTROL_DESIGN" or protocol.startswith("AP203_"):
                raise ValueError("Conflicting AP203 protocol declaration")

    # A layer or a colour is not a material parent. Apply this extra graph pass only
    # to files which actually contain presentation items. Shared face references
    # survive this test, an extra curve referenced only by a layer does not.
    if styles:
        incoming = reader.WS().Graph().SharingTable()
        for i in range(1, model.NbEntities() + 1):
            links = incoming.Value(i)
            if (
                not links.IsEmpty()
                and links.First() in styles
                and all(k in styles for k in links)
                and isinstance(model.Value(i), _GEOMETRY)
            ):
                raise ValueError("Independent geometry referenced only by STEP presentation")

    # A conversion's definition can legitimately use metres; all model lengths,
    # including uncertainty measures, must actually be expressed in millimetres.
    for measure in measures - factors:
        unit = measure.UnitComponent().NamedUnit()
        if isinstance(unit, _LENGTH):
            _millimetres(unit)
    if len(solids) > 1:
        raise ValueError("Multiple represented STEP solids")
    if solids:
        solid = next(iter(solids))
        if isinstance(solid, shape.StepShape_BrepWithVoids):
            return 1 + solid.NbVoids()
    return None


def _solid(root, expected_shells):
    while root.ShapeType() == "Compound":
        children = list(root)
        if len(children) != 1:
            raise ValueError("Expected a single solid without loose geometry")
        root = children[0]
    if root.ShapeType() != "Solid" or not root.isValid():
        raise ValueError("Expected one valid STEP solid")
    volume = root.Volume()
    shells = root.Shells()
    if (
        not isfinite(volume)
        or volume <= 0
        or not shells
        or any(not BRep_Tool.IsClosed_s(shell.wrapped) for shell in shells)
    ):
        raise ValueError("Expected closed STEP shells and positive finite volume")
    if expected_shells is not None and len(shells) != expected_shells:
        raise ValueError("STEP void lost during transfer")
    if len(shells) > 1:
        positive = 0
        for shell in shells:
            properties = GProp_GProps()
            BRepGProp.VolumeProperties_s(shell.wrapped, properties)
            signed = properties.Mass()
            if not isfinite(signed) or not signed:
                raise ValueError("Invalid STEP shell volume")
            positive += signed > 0
        if positive != 1:
            raise ValueError("Expected one outward shell and inward void shells")
    return root


def read_step(path):
    """Read one cq.Solid or raise ValueError. No writes or additional repair passes."""
    try:
        source = Path(path)
        data = source.read_bytes()
        # OCP stops at the first exchange file. Avoid treating text inside quoted
        # metadata (including doubled quotes) and ISO comments as a second file.
        if data.count(b"ISO-10303-21") > 2:
            records = re.sub(rb"/\*.*?\*/|'[^']*'", b"", data, flags=re.S)
            if len(re.findall(rb"(?<![\w-])ISO-10303-21\s*;", records)) > 1:
                raise ValueError("Multiple STEP exchange files")
        reader = STEPControl_Reader()
        if reader.ReadStream(str(source), BytesIO(data)) != IFSelect_RetDone:
            raise ValueError("STEP read failed")
        expected_shells = _metadata(reader)
        reader.SetSystemLengthUnit(1.0)
        if not reader.TransferRoots():
            raise ValueError("Empty STEP transfer")
        return _solid(cq.Shape.cast(reader.OneShape()), expected_shells)
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError("Could not validate STEP solid") from exc
