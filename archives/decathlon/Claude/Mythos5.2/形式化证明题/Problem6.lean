import Mathlib.LinearAlgebra.Matrix.Rank
import Mathlib.LinearAlgebra.Matrix.Adjugate
import Mathlib.LinearAlgebra.Matrix.NonsingularInverse
import Mathlib.LinearAlgebra.Matrix.Trace
import Mathlib.LinearAlgebra.Dual.Lemmas
import Mathlib.Topology.Instances.Matrix
import Mathlib.Analysis.Complex.Basic
import Mathlib.Tactic

section P6

open Matrix

lemma p6_limit {n : ℕ} (f : ℂ → Matrix (Fin n) (Fin n) ℂ) (hf : Continuous f)
    (dt : ℂ → ℂ) (hd : Continuous dt) (hd0 : dt 0 ≠ 0)
    (h : ∀ t, t ≠ 0 → dt t ≠ 0 → f t = 0) : f 0 = 0 := by
  have h2 : ∀ᶠ t in nhds (0:ℂ), dt t ≠ 0 := hd.continuousAt.eventually_ne hd0
  have h1 : ∀ᶠ t in nhdsWithin (0:ℂ) {0}ᶜ, f t = 0 := by
    filter_upwards [self_mem_nhdsWithin, nhdsWithin_le_nhds h2] with t ht ht2
    exact h t ht ht2
  have h3 : Filter.Tendsto f (nhdsWithin 0 {0}ᶜ) (nhds (f 0)) :=
    hf.continuousAt.tendsto.mono_left nhdsWithin_le_nhds
  have h4 : Filter.Tendsto f (nhdsWithin 0 {0}ᶜ) (nhds 0) :=
    Filter.Tendsto.congr' (h1.mono fun t ht => ht.symm) tendsto_const_nhds
  exact tendsto_nhds_unique h3 h4

lemma p6_alpha {n : ℕ} (D E A : Matrix (Fin n) (Fin n) ℂ) (r : ℕ)
    (hDD : D * D = D) (hDE : D * E = 0) (hED : E * D = 0) (hrank : D.rank = r)
    (t : ℂ) (ht : t ≠ 0) (hdet : (1 + t • (D * A * D)).det ≠ 0)
    (hr : (D + t • A).rank ≤ r) :
    (1 + t • (D * A * D)).det • (E * A * E) =
      t • (E * A * D * adjugate (1 + t • (D * A * D)) * D * A * E) := by
  obtain ⟨G, hG⟩ : ∃ G, G = 1 + t • (D * A * D) := ⟨_, rfl⟩
  obtain ⟨B, hB⟩ : ∃ B, B = D + t • A := ⟨_, rfl⟩
  rw [← hG]
  rw [← hG] at hdet
  rw [← hB] at hr
  have hGD : D * (B * D) = G * D := by
    rw [hB, hG]
    simp only [add_mul, mul_add, Matrix.smul_mul, Matrix.mul_smul, Matrix.one_mul, hDD,
      Matrix.mul_assoc]
  have hEB : E * (B * D) = t • (E * A * D) := by
    rw [hB]
    simp only [add_mul, mul_add, Matrix.smul_mul, Matrix.mul_smul, hDD, hED, zero_add,
      Matrix.mul_assoc]
  have hBE : B * E = t • (A * E) := by
    rw [hB, add_mul, hDE, zero_add, Matrix.smul_mul]
  have hrk : r ≤ (B * D).rank := by
    calc r = D.rank := hrank.symm
      _ = (G * D).rank := (rank_mul_eq_right_of_isUnit_det G D (isUnit_iff_ne_zero.mpr hdet)).symm
      _ = (D * (B * D)).rank := by rw [hGD]
      _ ≤ (B * D).rank := rank_mul_le_right _ _
  have hrange : LinearMap.range (B * D).mulVecLin = LinearMap.range B.mulVecLin := by
    apply Submodule.eq_of_le_of_finrank_le
    · rw [Matrix.mulVecLin_mul]; exact LinearMap.range_comp_le_range _ _
    · change B.rank ≤ (B * D).rank
      omega
  apply Matrix.mulVec_injective
  funext c
  have hmem : B *ᵥ (E *ᵥ c) ∈ LinearMap.range (B * D).mulVecLin := by
    rw [hrange]; exact ⟨E *ᵥ c, rfl⟩
  obtain ⟨d, hd⟩ := hmem
  have hd' : (B * D) *ᵥ d = (t • (A * E)) *ᵥ c := by
    rw [← hBE, ← Matrix.mulVec_mulVec c B E]; exact hd
  have h1 : (E * A * D) *ᵥ d = (E * A * E) *ᵥ c := by
    have h := congrArg (fun v => E *ᵥ v) hd'
    simp only [Matrix.mulVec_mulVec] at h
    rw [hEB, Matrix.mul_smul, Matrix.smul_mulVec, Matrix.smul_mulVec, ← Matrix.mul_assoc] at h
    exact smul_right_injective _ ht h
  have h2 : G.det • (D *ᵥ d) = t • ((adjugate G * D * A * E) *ᵥ c) := by
    have h := congrArg (fun v => (adjugate G * D) *ᵥ v) hd'
    simp only [Matrix.mulVec_mulVec] at h
    rw [Matrix.mul_assoc (adjugate G) D (B * D), hGD, ← Matrix.mul_assoc, adjugate_mul,
      Matrix.smul_mul, Matrix.one_mul, Matrix.smul_mulVec, Matrix.mul_smul,
      Matrix.smul_mulVec] at h
    rw [h]
    simp only [Matrix.mul_assoc]
  calc (G.det • (E * A * E)) *ᵥ c = G.det • ((E * A * D) *ᵥ d) := by
        rw [Matrix.smul_mulVec, h1]
    _ = (E * A * D) *ᵥ (G.det • (D *ᵥ d)) := by
        rw [Matrix.mulVec_smul, Matrix.mulVec_mulVec, Matrix.mul_assoc (E * A) D D, hDD]
    _ = (t • (E * A * D * adjugate G * D * A * E)) *ᵥ c := by
        rw [h2, Matrix.mulVec_smul, Matrix.mulVec_mulVec, Matrix.smul_mulVec]
        simp only [Matrix.mul_assoc]

lemma p6_blocks {n : ℕ} (D E A : Matrix (Fin n) (Fin n) ℂ) (r : ℕ)
    (hDD : D * D = D) (hDE : D * E = 0) (hED : E * D = 0) (hrank : D.rank = r)
    (hr : ∀ t : ℂ, (D + t • A).rank ≤ r) :
    E * A * E = 0 ∧ E * A * D * A * E = 0 ∧ E * A * D * A * D * A * E = 0 := by
  obtain ⟨G, hG⟩ : ∃ G : ℂ → Matrix (Fin n) (Fin n) ℂ, G = fun t => 1 + t • (D * A * D) :=
    ⟨_, rfl⟩
  have hGc : Continuous G := by
    rw [hG]; exact continuous_const.add (continuous_id.smul continuous_const)
  have hdetc : Continuous fun t => (G t).det := hGc.matrix_det
  have hadjc : Continuous fun t => adjugate (G t) := hGc.matrix_adjugate
  have hG0 : G 0 = 1 := by rw [hG]; simp
  have hdet0 : (G 0).det ≠ 0 := by rw [hG0, det_one]; exact one_ne_zero
  have halpha : ∀ t, t ≠ 0 → (G t).det ≠ 0 → (G t).det • (E * A * E) =
      t • (E * A * D * adjugate (G t) * D * A * E) := by
    intro t ht hdet
    rw [hG] at hdet ⊢
    exact p6_alpha D E A r hDD hDE hED hrank t ht hdet (hr t)
  have hcont1 : ∀ X Y : Matrix (Fin n) (Fin n) ℂ,
      Continuous fun t => X * adjugate (G t) * Y := fun X Y =>
    (continuous_const.matrix_mul hadjc).matrix_mul continuous_const
  have h1 : E * A * E = 0 := by
    have h := p6_limit
      (fun t => (G t).det • (E * A * E) - t • (E * A * D * adjugate (G t) * (D * A * E)))
      ((hdetc.smul continuous_const).sub (continuous_id.smul (hcont1 _ _)))
      (fun t => (G t).det) hdetc hdet0
      (fun t ht hdet => by
        have := halpha t ht hdet
        simp only [Matrix.mul_assoc] at this ⊢
        exact sub_eq_zero.mpr this)
    simpa [hG0] using h
  have h2' : ∀ t, t ≠ 0 → (G t).det ≠ 0 → E * A * D * adjugate (G t) * (D * A * E) = 0 := by
    intro t ht hdet
    have := halpha t ht hdet
    rw [h1, smul_zero] at this
    have h3 := (smul_eq_zero.mp this.symm).resolve_left ht
    simp only [Matrix.mul_assoc] at h3 ⊢
    exact h3
  have h2 : E * A * D * A * E = 0 := by
    have h := p6_limit (fun t => E * A * D * adjugate (G t) * (D * A * E)) (hcont1 _ _)
      (fun t => (G t).det) hdetc hdet0 h2'
    simp only [hG0, adjugate_one, Matrix.mul_one] at h
    have e : E * A * D * A * E = E * A * D * (D * A * E) := by
      simp only [Matrix.mul_assoc]
      rw [← Matrix.mul_assoc D D (A * E), hDD]
    rw [e]; exact h
  have h3' : ∀ t, t ≠ 0 → (G t).det ≠ 0 →
      E * A * D * A * D * adjugate (G t) * (D * A * E) = 0 := by
    intro t ht hdet
    have hΓ : adjugate (G t) = (G t).det • (1 : Matrix (Fin n) (Fin n) ℂ) -
        t • (D * A * D * adjugate (G t)) := by
      have hm := mul_adjugate (G t)
      have hGt : G t = 1 + t • (D * A * D) := by rw [hG]
      rw [hGt] at hm ⊢
      rw [add_mul, Matrix.one_mul, Matrix.smul_mul] at hm
      rw [← hm]
      abel
    have h4 := h2' t ht hdet
    rw [hΓ] at h4
    have h5 : E * A * D * ((G t).det • (1 : Matrix (Fin n) (Fin n) ℂ) -
        t • (D * A * D * adjugate (G t))) * (D * A * E) =
        (G t).det • (E * A * D * A * E) -
        t • (E * A * D * A * D * adjugate (G t) * (D * A * E)) := by
      simp only [Matrix.mul_sub, Matrix.sub_mul, Matrix.mul_smul, Matrix.smul_mul,
        Matrix.mul_one, Matrix.mul_assoc]
      rw [← Matrix.mul_assoc D D (A * (D * ((G t).adjugate * (D * (A * E))))),
        ← Matrix.mul_assoc D D (A * E), hDD]
    rw [h5, h2, smul_zero, zero_sub, neg_eq_zero] at h4
    exact (smul_eq_zero.mp h4).resolve_left ht
  have h3 : E * A * D * A * D * A * E = 0 := by
    have h := p6_limit (fun t => E * A * D * A * D * adjugate (G t) * (D * A * E)) (hcont1 _ _)
      (fun t => (G t).det) hdetc hdet0 h3'
    simp only [hG0, adjugate_one, Matrix.mul_one] at h
    have e : E * A * D * A * D * A * E = E * A * D * A * D * (D * A * E) := by
      simp only [Matrix.mul_assoc]
      rw [← Matrix.mul_assoc D D (A * E), hDD]
    rw [e]; exact h
  exact ⟨h1, h2, h3⟩

lemma p6_pairing {V : Type*} [AddCommGroup V] [Module ℂ V] [FiniteDimensional ℂ V]
    (b : V →ₗ[ℂ] Module.Dual ℂ V) (hb : Function.Injective b)
    (W Y : Submodule ℂ V) (h : ∀ y ∈ Y, ∀ z ∈ W, b y z = 0) :
    Module.finrank ℂ W + Module.finrank ℂ Y ≤ Module.finrank ℂ V := by
  have h1 : Y.map b ≤ W.dualAnnihilator := by
    rintro _ ⟨y, hy, rfl⟩
    rw [Submodule.mem_dualAnnihilator]
    intro z hz
    exact h y hy z hz
  have h2 : Module.finrank ℂ (Y.map b) = Module.finrank ℂ Y :=
    (Submodule.equivMapOfInjective b hb Y).finrank_eq.symm
  have h3 := Subspace.finrank_add_finrank_dualAnnihilator_eq W
  have h4 := Submodule.finrank_mono h1
  omega

lemma p6_rn {V V' : Type*} [AddCommGroup V] [Module ℂ V] [FiniteDimensional ℂ V]
    [AddCommGroup V'] [Module ℂ V'] (φ : V →ₗ[ℂ] V') (S : Submodule ℂ V) :
    Module.finrank ℂ (S.map φ) + Module.finrank ℂ (S ⊓ LinearMap.ker φ : Submodule ℂ V) =
      Module.finrank ℂ S := by
  have h := LinearMap.finrank_range_add_finrank_ker (φ.domRestrict S)
  have e1 : LinearMap.range (φ.domRestrict S) = S.map φ := by
    rw [LinearMap.domRestrict, LinearMap.range_comp, Submodule.range_subtype]
  have e2 : Module.finrank ℂ (LinearMap.ker (φ.domRestrict S)) =
      Module.finrank ℂ (S ⊓ LinearMap.ker φ : Submodule ℂ V) := by
    have e3 : LinearMap.ker (φ.domRestrict S) =
        Submodule.comap S.subtype (S ⊓ LinearMap.ker φ) := by
      rw [LinearMap.domRestrict, LinearMap.ker_comp, Submodule.comap_inf,
        Submodule.comap_subtype_self, top_inf_eq]
    rw [e3]
    exact (Submodule.comapSubtypeEquivOfLe (inf_le_left : S ⊓ LinearMap.ker φ ≤ S)).finrank_eq
  rw [e1, e2] at h
  exact h

def p6_phi {n : ℕ} (X Y : Matrix (Fin n) (Fin n) ℂ) :
    Matrix (Fin n) (Fin n) ℂ →ₗ[ℂ] Matrix (Fin n) (Fin n) ℂ where
  toFun Z := X * Z * Y
  map_add' Z1 Z2 := by rw [Matrix.mul_add, Matrix.add_mul]
  map_smul' c Z := by simp

lemma p6_phi_apply {n : ℕ} (X Y Z : Matrix (Fin n) (Fin n) ℂ) : p6_phi X Y Z = X * Z * Y := rfl

noncomputable def p6_tr (n : ℕ) :
    Matrix (Fin n) (Fin n) ℂ →ₗ[ℂ] Module.Dual ℂ (Matrix (Fin n) (Fin n) ℂ) :=
  LinearMap.mk₂ ℂ (fun Y Z => (Z * Y).trace)
    (fun Y1 Y2 Z => by rw [Matrix.mul_add, Matrix.trace_add])
    (fun c Y Z => by rw [Matrix.mul_smul, Matrix.trace_smul])
    (fun Y Z1 Z2 => by rw [Matrix.add_mul, Matrix.trace_add])
    (fun c Y Z => by rw [Matrix.smul_mul, Matrix.trace_smul])

lemma p6_tr_apply {n : ℕ} (Y Z : Matrix (Fin n) (Fin n) ℂ) : p6_tr n Y Z = (Z * Y).trace := rfl

lemma p6_tr_inj (n : ℕ) : Function.Injective (p6_tr n) := by
  rw [← LinearMap.ker_eq_bot, LinearMap.ker_eq_bot']
  intro Y hY
  ext i j
  have h := LinearMap.congr_fun hY (Matrix.single j i 1)
  rw [p6_tr_apply, Matrix.trace] at h
  simp only [Matrix.diag_apply] at h
  rw [Finset.sum_eq_single j] at h
  · rw [Matrix.single_mul_apply_same, one_mul] at h
    exact h
  · intro b _ hb
    exact Matrix.single_mul_apply_of_ne _ _ _ _ _ hb _
  · intro h'; exact absurd (Finset.mem_univ j) h'

lemma p6_dimHD {n : ℕ} (T : Finset (Fin n)) (D E : Matrix (Fin n) (Fin n) ℂ)
    (hD : D = diagonal (fun i => if i ∈ T then (1:ℂ) else 0)) (hE : E = 1 - D)
    (H : Submodule ℂ (Matrix (Fin n) (Fin n) ℂ)) (hH : ∀ Z ∈ H, Z * E = 0) :
    Module.finrank ℂ H ≤ n * T.card := by
  let κ : Matrix (Fin n) (Fin n) ℂ →ₗ[ℂ] Matrix (Fin n) T ℂ :=
    { toFun := fun Z i j => Z i j.1
      map_add' := fun _ _ => rfl
      map_smul' := fun _ _ => rfl }
  have hinj : Function.Injective (κ ∘ₗ H.subtype) := by
    rw [← LinearMap.ker_eq_bot, LinearMap.ker_eq_bot']
    rintro ⟨Z, hZ⟩ h0
    apply Subtype.ext
    ext i j
    by_cases hj : j ∈ T
    · exact congrFun (congrFun h0 i) ⟨j, hj⟩
    · have h1 := hH Z hZ
      have h2 := congrFun (congrFun h1 i) j
      rw [hE, Matrix.mul_sub, Matrix.mul_one, hD] at h2
      simpa [Matrix.sub_apply, Matrix.mul_diagonal, hj] using h2
  have h := LinearMap.finrank_le_finrank_of_injective hinj
  rw [Module.finrank_matrix, Fintype.card_fin, Fintype.card_coe, Module.finrank_self,
    mul_one] at h
  exact h

lemma p6_normalized {n : ℕ} (T : Finset (Fin n)) (S : Submodule ℂ (Matrix (Fin n) (Fin n) ℂ))
    (D E : Matrix (Fin n) (Fin n) ℂ)
    (hD : D = diagonal (fun i => if i ∈ T then (1:ℂ) else 0)) (hE : E = 1 - D)
    (hDS : D ∈ S) (hS : ∀ A ∈ S, A.rank ≤ T.card) :
    Module.finrank ℂ S ≤ n * T.card ∧
    (Module.finrank ℂ S = n * T.card → (∀ A ∈ S, E * A = 0) ∨ (∀ A ∈ S, A * E = 0)) := by
  have hDD : D * D = D := by
    rw [hD, diagonal_mul_diagonal]; congr 1; funext i; split_ifs <;> simp
  have hDE : D * E = 0 := by rw [hE, mul_sub, mul_one, hDD, sub_self]
  have hED : E * D = 0 := by rw [hE, sub_mul, one_mul, hDD, sub_self]
  have hEE : E * E = E := by
    have h1 : E * E = E * (1 - D) := by rw [← hE]
    rw [h1, mul_sub, mul_one, hED, sub_zero]
  have hsum : D + E = 1 := by rw [hE]; abel
  have hDD' : ∀ X : Matrix (Fin n) (Fin n) ℂ, D * (D * X) = D * X := fun X => by
    rw [← Matrix.mul_assoc, hDD]
  have hEE' : ∀ X : Matrix (Fin n) (Fin n) ℂ, E * (E * X) = E * X := fun X => by
    rw [← Matrix.mul_assoc, hEE]
  have hDE' : ∀ X : Matrix (Fin n) (Fin n) ℂ, D * (E * X) = 0 := fun X => by
    rw [← Matrix.mul_assoc, hDE, Matrix.zero_mul]
  have hED' : ∀ X : Matrix (Fin n) (Fin n) ℂ, E * (D * X) = 0 := fun X => by
    rw [← Matrix.mul_assoc, hED, Matrix.zero_mul]
  have hrank : D.rank = T.card := by
    rw [hD, rank_diagonal, Fintype.card_subtype]
    congr 1
    ext i
    simp
  have hblocks : ∀ A ∈ S,
      E * A * E = 0 ∧ E * A * D * A * E = 0 ∧ E * A * D * A * D * A * E = 0 := by
    intro A hA
    exact p6_blocks D E A T.card hDD hDE hED hrank
      (fun t => hS _ (S.add_mem hDS (S.smul_mem t hA)))
  have hpolar : ∀ A ∈ S, ∀ B ∈ S, E * A * D * B * E + E * B * D * A * E = 0 := by
    intro A hA B hB
    have h1 := (hblocks (A + B) (S.add_mem hA hB)).2.1
    have h2 := (hblocks A hA).2.1
    have h3 := (hblocks B hB).2.1
    have h4 : E * (A + B) * D * (A + B) * E = E * A * D * A * E + E * B * D * B * E +
        (E * A * D * B * E + E * B * D * A * E) := by
      simp only [Matrix.mul_add, Matrix.add_mul]; abel
    rw [h4, h2, h3, zero_add, zero_add] at h1
    exact h1
  have hEA : ∀ A ∈ S, E * A = E * A * D := by
    intro A hA
    have h0 := (hblocks A hA).1
    calc E * A = E * A * (D + E) := by rw [hsum, Matrix.mul_one]
      _ = E * A * D + E * A * E := Matrix.mul_add _ _ _
      _ = E * A * D := by rw [h0, add_zero]
  have hAE : ∀ A ∈ S, A * E = D * A * E := by
    intro A hA
    have h0 := (hblocks A hA).1
    calc A * E = (D + E) * A * E := by rw [hsum, Matrix.one_mul]
      _ = D * A * E + E * A * E := by rw [Matrix.add_mul, Matrix.add_mul]
      _ = D * A * E := by rw [h0, add_zero]
  -- the dimension count
  have hrn1 := p6_rn (p6_phi E D) S
  have hrn2 := p6_rn (p6_phi D E) (S ⊓ LinearMap.ker (p6_phi E D))
  have hI : Module.finrank ℂ (S.map (p6_phi E D)) +
      Module.finrank ℂ ((S ⊓ LinearMap.ker (p6_phi E D)).map (p6_phi D E)) ≤
      Module.finrank ℂ (LinearMap.range (p6_phi E D)) := by
    have hdisj : S.map (p6_phi E D) ⊓ LinearMap.ker (p6_phi E D) = ⊥ := by
      rw [eq_bot_iff]
      rintro Z ⟨hZ1, hZ2⟩
      obtain ⟨A, hA, rfl⟩ := hZ1
      have hZ2' : p6_phi E D (p6_phi E D A) = 0 := hZ2
      simp only [p6_phi_apply] at hZ2' ⊢
      have e : E * (E * A * D) * D = E * A * D := by
        simp only [Matrix.mul_assoc, hEE', hDD]
      rw [e] at hZ2'
      rw [Submodule.mem_bot]
      exact hZ2'
    have hpair := p6_pairing (p6_tr n) (p6_tr_inj n)
      (S.map (p6_phi E D) ⊔ LinearMap.ker (p6_phi E D))
      ((S ⊓ LinearMap.ker (p6_phi E D)).map (p6_phi D E)) (by
        rintro Y ⟨B, hB, rfl⟩ Z hZ
        obtain ⟨Z1, hZ1, Z2, hZ2, rfl⟩ := Submodule.mem_sup.mp hZ
        obtain ⟨A, hA, rfl⟩ := hZ1
        rw [map_add, p6_tr_apply, p6_tr_apply]
        have hB1 : B ∈ S := hB.1
        have hB2 : E * B * D = 0 := hB.2
        have hZ2' : E * Z2 * D = 0 := hZ2
        have t1 : p6_phi E D A * p6_phi D E B = 0 := by
          simp only [p6_phi_apply]
          have h1 := hpolar A hA B hB1
          have h2 : E * B * D * A * E = 0 := by rw [hB2, Matrix.zero_mul, Matrix.zero_mul]
          rw [h2, add_zero] at h1
          calc E * A * D * (D * B * E) = E * A * D * B * E := by
                simp only [Matrix.mul_assoc, hDD']
            _ = 0 := h1
        have t2 : (Z2 * p6_phi D E B).trace = 0 := by
          simp only [p6_phi_apply]
          calc (Z2 * (D * B * E)).trace = ((Z2 * D * B) * E).trace := by
                simp only [Matrix.mul_assoc]
            _ = (E * (Z2 * D * B)).trace := Matrix.trace_mul_comm _ _
            _ = ((E * Z2 * D) * B).trace := by simp only [Matrix.mul_assoc]
            _ = 0 := by rw [hZ2', Matrix.zero_mul, Matrix.trace_zero]
        rw [t1, Matrix.trace_zero, t2, add_zero])
    have hsup := Submodule.finrank_sup_add_finrank_inf_eq (S.map (p6_phi E D))
      (LinearMap.ker (p6_phi E D))
    rw [hdisj, finrank_bot, add_zero] at hsup
    have hrnφ := LinearMap.finrank_range_add_finrank_ker (p6_phi E D)
    have hM : Module.finrank ℂ (Matrix (Fin n) (Fin n) ℂ) = n * n := by
      rw [Module.finrank_matrix, Fintype.card_fin, Module.finrank_self, mul_one]
    omega
  have hII : (S ⊓ LinearMap.ker (p6_phi E D)) ⊓ LinearMap.ker (p6_phi D E) ≤
      LinearMap.range (p6_phi D D) := by
    intro A hA
    have hA1 : A ∈ S := hA.1.1
    have hA2 : E * A * D = 0 := hA.1.2
    have hA3 : D * A * E = 0 := hA.2
    have h0 := (hblocks A hA1).1
    refine ⟨A, ?_⟩
    rw [p6_phi_apply]
    calc D * A * D = (D + E) * A * (D + E) := by
          simp only [Matrix.add_mul, Matrix.mul_add]
          rw [hA2, hA3, h0]; simp
      _ = A := by rw [hsum, Matrix.one_mul, Matrix.mul_one]
  have hIII : Module.finrank ℂ (LinearMap.range (p6_phi E D)) +
      Module.finrank ℂ (LinearMap.range (p6_phi D D)) ≤ n * T.card := by
    have hle : LinearMap.range (p6_phi E D) ⊔ LinearMap.range (p6_phi D D) ≤
        LinearMap.ker (p6_phi 1 E) := by
      apply sup_le
      · rintro _ ⟨Z, rfl⟩
        rw [LinearMap.mem_ker]
        simp only [p6_phi_apply, Matrix.one_mul, Matrix.mul_assoc, hDE, Matrix.mul_zero]
      · rintro _ ⟨Z, rfl⟩
        rw [LinearMap.mem_ker]
        simp only [p6_phi_apply, Matrix.one_mul, Matrix.mul_assoc, hDE, Matrix.mul_zero]
    have hdisj2 : LinearMap.range (p6_phi E D) ⊓ LinearMap.range (p6_phi D D) = ⊥ := by
      rw [eq_bot_iff]
      rintro Z ⟨⟨Z1, rfl⟩, ⟨Z2, hZ2⟩⟩
      simp only [p6_phi_apply] at hZ2 ⊢
      have e : E * Z1 * D = E * (E * Z1 * D) := by
        simp only [Matrix.mul_assoc, hEE']
      rw [Submodule.mem_bot, e, ← hZ2]
      simp only [Matrix.mul_assoc, hED']
    have hsup2 := Submodule.finrank_sup_add_finrank_inf_eq (LinearMap.range (p6_phi E D))
      (LinearMap.range (p6_phi D D))
    rw [hdisj2, finrank_bot, add_zero] at hsup2
    have h1 := Submodule.finrank_mono hle
    have h2 := p6_dimHD T D E hD hE (LinearMap.ker (p6_phi 1 E)) (by
      intro Z hZ
      have : p6_phi 1 E Z = 0 := hZ
      rw [p6_phi_apply, Matrix.one_mul] at this
      exact this)
    omega
  have hmono := Submodule.finrank_mono hII
  refine ⟨by omega, ?_⟩
  intro heq
  have hS00 : (S ⊓ LinearMap.ker (p6_phi E D)) ⊓ LinearMap.ker (p6_phi D E) =
      LinearMap.range (p6_phi D D) := Submodule.eq_of_le_of_finrank_le hII (by omega)
  have hall : ∀ C, D * C * D ∈ S := by
    intro C
    have h1 : p6_phi D D C ∈ LinearMap.range (p6_phi D D) := ⟨C, rfl⟩
    rw [← hS00] at h1
    exact h1.1.1
  by_contra hcon
  rw [not_or] at hcon
  obtain ⟨hc1, hc2⟩ := hcon
  push_neg at hc1 hc2
  obtain ⟨A1, hA1, hA1'⟩ := hc1
  obtain ⟨A2, hA2, hA2'⟩ := hc2
  rw [hEA A1 hA1] at hA1'
  rw [hAE A2 hA2] at hA2'
  obtain ⟨A', hA'S, hZ, hY⟩ : ∃ A' ∈ S, E * A' * D ≠ 0 ∧ D * A' * E ≠ 0 := by
    by_cases c1 : D * A1 * E = 0
    · by_cases c2 : E * A2 * D = 0
      · refine ⟨A1 + A2, S.add_mem hA1 hA2, ?_, ?_⟩
        · rw [Matrix.mul_add, Matrix.add_mul, c2, add_zero]; exact hA1'
        · rw [Matrix.mul_add, Matrix.add_mul, c1, zero_add]; exact hA2'
      · exact ⟨A2, hA2, c2, hA2'⟩
    · exact ⟨A1, hA1, hA1', c1⟩
  have hC : ∀ C, E * A' * D * C * (D * A' * E) = 0 := by
    intro C
    have h1 := (hblocks (A' + D * C * D) (S.add_mem hA'S (hall C))).2.2
    have h0 := (hblocks A' hA'S).2.2
    have e3 : E * (A' + D * C * D) * D * (A' + D * C * D) * D * (A' + D * C * D) * E =
        E * A' * D * A' * D * A' * E + E * A' * D * C * (D * A' * E) := by
      simp only [Matrix.mul_add, Matrix.add_mul, Matrix.mul_assoc, hDD', hED', hDE, hDD,
        Matrix.mul_zero, Matrix.zero_mul, add_zero, zero_add]
    rw [e3, h0, zero_add] at h1
    exact h1
  obtain ⟨i, j, hij⟩ : ∃ i j, (E * A' * D) i j ≠ 0 := by
    by_contra hno
    push_neg at hno
    apply hZ
    ext i j
    exact hno i j
  obtain ⟨k, l, hkl⟩ : ∃ k l, (D * A' * E) k l ≠ 0 := by
    by_contra hno
    push_neg at hno
    apply hY
    ext k l
    exact hno k l
  have h := congrFun (congrFun (hC (Matrix.single j k 1)) i) l
  rw [Matrix.mul_apply, Finset.sum_eq_single k] at h
  · rw [Matrix.mul_single_apply_same, mul_one] at h
    exact (mul_ne_zero hij hkl) h
  · intro b _ hb
    rw [Matrix.mul_single_apply_of_ne _ _ _ _ _ hb, zero_mul]
  · intro h'; exact absurd (Finset.mem_univ k) h'

lemma p6_main (n r : ℕ) (hr : r ≤ n)
    (S : Submodule ℂ (Matrix (Fin n) (Fin n) ℂ))
    (hS : ∀ A ∈ S, A.rank ≤ r) :
    Module.finrank ℂ S ≤ n * r ∧ (Module.finrank ℂ S = n * r →
      (∃ U : Submodule ℂ (Fin n → ℂ), Module.finrank ℂ U = r ∧
        ∀ A ∈ S, LinearMap.range A.mulVecLin ≤ U) ∨
      (∃ W : Submodule ℂ (Fin n → ℂ), Module.finrank ℂ W = n - r ∧
        ∀ A ∈ S, W ≤ LinearMap.ker A.mulVecLin)) := by
  classical
  -- a matrix of maximal rank
  have hex : ∃ k, ∃ A ∈ S, r - A.rank = k := ⟨_, 0, S.zero_mem, rfl⟩
  obtain ⟨P, hPS, hPk⟩ := Nat.find_spec hex
  have hPmax : ∀ A ∈ S, A.rank ≤ P.rank := by
    intro A hA
    have h1 := Nat.find_min' hex ⟨A, hA, rfl⟩
    have h2 := hS A hA
    have h3 := hS P hPS
    omega
  have hPr : P.rank ≤ r := hS P hPS
  -- rank normal form
  obtain ⟨V, U, e, hV, hU, hVPU⟩ := exists_rank_normal_form P
  rw [isUnit_iff_isUnit_det] at hV hU
  obtain ⟨T, hT⟩ : ∃ T : Finset (Fin n), T = Finset.univ.filter (fun i => (e i).isLeft) :=
    ⟨_, rfl⟩
  obtain ⟨D, hD⟩ : ∃ D : Matrix (Fin n) (Fin n) ℂ,
      D = diagonal (fun i => if i ∈ T then (1:ℂ) else 0) := ⟨_, rfl⟩
  have hVPU' : V * P * U = D := by
    rw [hVPU, ← diagonal_one, ← diagonal_zero, fromBlocks_diagonal, submatrix_diagonal_equiv, hD]
    congr 1
    funext i
    simp only [Function.comp, hT, Finset.mem_filter, Finset.mem_univ, true_and]
    rcases h : e i with a | b <;> simp
  have hDrank : D.rank = T.card := by
    rw [hD, rank_diagonal, Fintype.card_subtype]
    congr 1
    ext i
    simp
  have hTcard : T.card = P.rank := by
    rw [← hDrank, ← hVPU', rank_mul_eq_left_of_isUnit_det U _ hU,
      rank_mul_eq_right_of_isUnit_det V _ hV]
  -- transformed space
  have hΛinj : Function.Injective (p6_phi V U) := by
    intro A B hAB
    have h1 : V * A * U = V * B * U := hAB
    have h2 := congrArg (fun X => V⁻¹ * X * U⁻¹) h1
    simp only [Matrix.mul_assoc, mul_nonsing_inv _ hU, Matrix.mul_one] at h2
    rw [← Matrix.mul_assoc, ← Matrix.mul_assoc, nonsing_inv_mul _ hV, Matrix.one_mul,
      Matrix.one_mul] at h2
    exact h2
  have hfin : Module.finrank ℂ (S.map (p6_phi V U)) = Module.finrank ℂ S :=
    (Submodule.equivMapOfInjective (p6_phi V U) hΛinj S).finrank_eq.symm
  have hDS' : D ∈ S.map (p6_phi V U) := ⟨P, hPS, hVPU'⟩
  have hS' : ∀ A ∈ S.map (p6_phi V U), A.rank ≤ T.card := by
    rintro _ ⟨A, hA, rfl⟩
    rw [hTcard]
    change (V * A * U).rank ≤ P.rank
    rw [rank_mul_eq_left_of_isUnit_det U _ hU, rank_mul_eq_right_of_isUnit_det V _ hV]
    exact hPmax A hA
  obtain ⟨hb1, hb2⟩ := p6_normalized T (S.map (p6_phi V U)) D (1 - D) hD rfl hDS' hS'
  rw [hfin, hTcard] at hb1 hb2
  constructor
  · calc Module.finrank ℂ S ≤ n * P.rank := hb1
      _ ≤ n * r := Nat.mul_le_mul_left n hPr
  · intro heq
    have hPr' : P.rank = r := by
      rcases Nat.eq_zero_or_pos n with hn | hn
      · omega
      · have h1 : n * r ≤ n * P.rank := by rw [← heq]; exact hb1
        have h2 := Nat.le_of_mul_le_mul_left h1 hn
        omega
    rw [hPr'] at hb2
    have hDr : D.rank = r := by rw [hDrank, hTcard, hPr']
    rcases hb2 heq with h | h
    · left
      refine ⟨LinearMap.range (V⁻¹ * D).mulVecLin, ?_, ?_⟩
      · change (V⁻¹ * D).rank = r
        rw [rank_mul_eq_right_of_isUnit_det V⁻¹ D (isUnit_nonsing_inv_det V hV)]
        exact hDr
      · intro A hA
        have h1 : (1 - D) * (V * A * U) = 0 := h _ ⟨A, hA, rfl⟩
        have h2 : V * A * U = D * (V * A * U) := by
          rw [sub_mul, one_mul, sub_eq_zero] at h1; exact h1
        have h3 : A = (V⁻¹ * D) * (V * A) := by
          have h4 := congrArg (fun X => V⁻¹ * X * U⁻¹) h2
          simp only [Matrix.mul_assoc, mul_nonsing_inv _ hU, Matrix.mul_one] at h4
          rw [← Matrix.mul_assoc V⁻¹ V A, nonsing_inv_mul _ hV, Matrix.one_mul] at h4
          rw [Matrix.mul_assoc]
          exact h4
        rw [h3, Matrix.mulVecLin_mul]
        exact LinearMap.range_comp_le_range _ _
    · right
      refine ⟨LinearMap.ker (D * U⁻¹).mulVecLin, ?_, ?_⟩
      · have h1 := LinearMap.finrank_range_add_finrank_ker (D * U⁻¹).mulVecLin
        have h2 : Module.finrank ℂ (LinearMap.range (D * U⁻¹).mulVecLin) = r := by
          change (D * U⁻¹).rank = r
          rw [rank_mul_eq_left_of_isUnit_det U⁻¹ D (isUnit_nonsing_inv_det U hU)]
          exact hDr
        rw [h2, Module.finrank_fintype_fun_eq_card, Fintype.card_fin] at h1
        omega
      · intro A hA
        have h1 : (V * A * U) * (1 - D) = 0 := h _ ⟨A, hA, rfl⟩
        have h2 : V * A * U = V * A * U * D := by
          rw [mul_sub, mul_one, sub_eq_zero] at h1; exact h1
        have h3 : A = (A * U) * (D * U⁻¹) := by
          have h4 := congrArg (fun X => V⁻¹ * X * U⁻¹) h2
          simp only [Matrix.mul_assoc] at h4
          rw [mul_nonsing_inv _ hU, Matrix.mul_one, ← Matrix.mul_assoc V⁻¹ V A,
            nonsing_inv_mul _ hV, Matrix.one_mul,
            ← Matrix.mul_assoc V⁻¹ V (A * (U * (D * U⁻¹))),
            nonsing_inv_mul _ hV, Matrix.one_mul] at h4
          rw [Matrix.mul_assoc]
          exact h4
        have h5 : LinearMap.ker (D * U⁻¹).mulVecLin ≤
            LinearMap.ker ((A * U) * (D * U⁻¹)).mulVecLin := by
          rw [Matrix.mulVecLin_mul (A * U) (D * U⁻¹)]
          exact LinearMap.ker_le_ker_comp (D * U⁻¹).mulVecLin (A * U).mulVecLin
        rw [← h3] at h5
        exact h5


end P6

theorem problem6 (n r : ℕ) (hr : r ≤ n)
    (S : Submodule ℂ (Matrix (Fin n) (Fin n) ℂ))
    (hS : ∀ A ∈ S, A.rank ≤ r) :
    Module.finrank ℂ S ≤ n * r ∧ (Module.finrank ℂ S = n * r →
      (∃ U : Submodule ℂ (Fin n → ℂ), Module.finrank ℂ U = r ∧
        ∀ A ∈ S, LinearMap.range A.mulVecLin ≤ U) ∨
      (∃ W : Submodule ℂ (Fin n → ℂ), Module.finrank ℂ W = n - r ∧
        ∀ A ∈ S, W ≤ LinearMap.ker A.mulVecLin)) := by
  exact p6_main n r hr S hS
