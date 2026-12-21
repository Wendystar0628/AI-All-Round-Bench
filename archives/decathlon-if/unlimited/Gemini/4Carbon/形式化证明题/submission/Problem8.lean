import Mathlib.Data.Finset.Powerset
import Mathlib.Data.Fintype.BigOperators
import Mathlib.Data.Nat.Choose.Lucas
import Mathlib.Data.Nat.Factorization.Induction
import Mathlib.FieldTheory.ChevalleyWarning

section Problem8Aux

open Finset MvPolynomial

private lemma kemnitz_prime_two {ι : Type*} [DecidableEq ι]
    (v : ι → ZMod 2 × ZMod 2) (X : Finset ι) (hX : X.card = 5) :
    ∃ I ⊆ X, I.card = 2 ∧ ∑ i ∈ I, v i = 0 := by
  have hlt : Fintype.card (ZMod 2 × ZMod 2) < Fintype.card X := by
    simp [Fintype.card_prod, ZMod.card, hX]
  obtain ⟨x, y, hxy, heq⟩ := Fintype.exists_ne_map_eq_of_card_lt (fun x : X => v x.1) hlt
  have hval_ne : x.1 ≠ y.1 := fun h => hxy (Subtype.ext h)
  refine ⟨{x.1, y.1}, ?_, Finset.card_pair hval_ne, ?_⟩
  · intro z hz
    rcases Finset.mem_insert.mp hz with rfl | hz'
    · exact x.2
    · rw [Finset.mem_singleton.mp hz']
      exact y.2
  · rw [Finset.sum_pair hval_ne, ← heq]
    ext <;> simp only [Prod.fst_add, Prod.snd_add, Prod.fst_zero, Prod.snd_zero] <;>
      exact CharTwo.add_self_eq_zero _

private def suppOf {ι : Type*} [DecidableEq ι] {p : ℕ}
    (J : Finset ι) (c : J → ZMod p) : Finset ι :=
  (Finset.univ.filter (fun j : J => c j ≠ 0)).map ⟨Subtype.val, Subtype.val_injective⟩

private lemma mem_suppOf {ι : Type*} [DecidableEq ι] {p : ℕ}
    (J : Finset ι) (c : J → ZMod p) (i : ι) :
    i ∈ suppOf J c ↔ ∃ hi : i ∈ J, c ⟨i, hi⟩ ≠ 0 := by
  simp [suppOf]

private lemma suppOf_subset {ι : Type*} [DecidableEq ι] {p : ℕ}
    (J : Finset ι) (c : J → ZMod p) : suppOf J c ⊆ J := by
  intro i hi
  rcases (mem_suppOf J c i).mp hi with ⟨hiJ, _⟩
  exact hiJ

private lemma card_fiber_suppOf {ι : Type*} [DecidableEq ι] {p : ℕ} [Fact p.Prime]
    (J I : Finset ι) (hIJ : I ⊆ J) :
    ((Finset.univ.filter (fun c : J → ZMod p => suppOf J c = I)).card : ZMod p) =
      (-1 : ZMod p) ^ I.card := by
  have hp : p.Prime := Fact.out
  let S : J → Finset (ZMod p) := fun j =>
    if (j : ι) ∈ I then Finset.univ.erase 0 else {0}
  have hfib : Finset.univ.filter (fun c : J → ZMod p => suppOf J c = I) =
      Fintype.piFinset S := by
    ext c
    simp only [Finset.mem_filter, Finset.mem_univ, true_and, Fintype.mem_piFinset, S]
    constructor
    · intro hsupp j
      subst hsupp
      by_cases hjI : (j : ι) ∈ suppOf J c
      · rcases (mem_suppOf J c j.1).mp hjI with ⟨_, hne⟩
        simp [hjI, hne]
      · have h0 : c j = 0 := by
          by_contra hne
          exact hjI ((mem_suppOf J c j.1).mpr ⟨j.2, hne⟩)
        simp [hjI, h0]
    · intro hall
      ext i
      rw [mem_suppOf]
      constructor
      · rintro ⟨hiJ, hc⟩
        have hj := hall ⟨i, hiJ⟩
        by_cases hiI : i ∈ I
        · exact hiI
        · simp only [hiI, ↓reduceIte, Finset.mem_singleton] at hj
          exact False.elim (hc hj)
      · intro hiI
        have hiJ : i ∈ J := hIJ hiI
        have hj := hall ⟨i, hiJ⟩
        simp only [hiI, ↓reduceIte, Finset.mem_erase, Finset.mem_univ, and_true] at hj
        exact ⟨hiJ, hj⟩
  rw [hfib, Fintype.card_piFinset, Nat.cast_prod]
  have hterm : ∀ j : J, ((S j).card : ZMod p) = if (j : ι) ∈ I then (-1 : ZMod p) else 1 := by
    intro j
    dsimp only [S]
    split_ifs with hj
    · rw [Finset.card_erase_of_mem (Finset.mem_univ _), Finset.card_univ, ZMod.card,
        Nat.cast_sub hp.one_lt.le]
      simp
    · simp
  simp_rw [hterm]
  have hprod_attach : (∏ j : J, if (j : ι) ∈ I then (-1 : ZMod p) else 1) =
      ∏ i ∈ J, if i ∈ I then (-1 : ZMod p) else 1 := by
    rw [← Finset.prod_coe_sort J (fun i => if i ∈ I then (-1 : ZMod p) else 1)]
  rw [hprod_attach, ← Finset.prod_filter]
  have hfilt : J.filter (fun i => i ∈ I) = I := by
    ext i
    simp only [Finset.mem_filter]
    exact ⟨fun h => h.2, fun h => ⟨hIJ h, h⟩⟩
  rw [hfilt, Finset.prod_const]

private lemma sum_over_suppOf {ι : Type*} [DecidableEq ι] {p : ℕ} [Fact p.Prime]
    (J : Finset ι) (g : Finset ι → ZMod p) :
    (∑ c : J → ZMod p, g (suppOf J c)) =
      ∑ I ∈ J.powerset, (-1 : ZMod p) ^ I.card * g I := by
  have hmaps : ∀ c ∈ (Finset.univ : Finset (J → ZMod p)), suppOf J c ∈ J.powerset :=
    fun c _ => Finset.mem_powerset.mpr (suppOf_subset J c)
  rw [← Finset.sum_fiberwise_of_maps_to hmaps]
  refine Finset.sum_congr rfl fun I hI => ?_
  have hIJ : I ⊆ J := Finset.mem_powerset.mp hI
  have hcongr : (∑ c ∈ Finset.univ.filter (fun c : J → ZMod p => suppOf J c = I),
      g (suppOf J c)) =
      ∑ _c ∈ Finset.univ.filter (fun c : J → ZMod p => suppOf J c = I), g I :=
    Finset.sum_congr rfl fun c hc => by rw [(Finset.mem_filter.mp hc).2]
  rw [hcongr, Finset.sum_const, nsmul_eq_mul, card_fiber_suppOf J I hIJ]

private lemma totalDegree_linear_pow {σ : Type*} {p : ℕ} [Fact p.Prime]
    (a : σ → ZMod p) [Fintype σ] :
    (∑ j : σ, C (a j) * (X j : MvPolynomial σ (ZMod p)) ^ (p - 1)).totalDegree ≤ p - 1 := by
  refine totalDegree_finsetSum_le fun j _ => ?_
  calc (C (a j) * (X j : MvPolynomial σ (ZMod p)) ^ (p - 1)).totalDegree
      ≤ (C (a j) : MvPolynomial σ (ZMod p)).totalDegree +
          ((X j : MvPolynomial σ (ZMod p)) ^ (p - 1)).totalDegree := totalDegree_mul _ _
    _ ≤ 0 + (p - 1) := by
        rw [totalDegree_C]
        exact Nat.add_le_add_left (totalDegree_X_pow j (p - 1)).le 0
    _ = p - 1 := zero_add _

private lemma totalDegree_indicator_le {σ : Type*} {p : ℕ} (Q : MvPolynomial σ (ZMod p))
    (hQ : Q.totalDegree ≤ p - 1) :
    (1 - Q ^ (p - 1)).totalDegree ≤ (p - 1) * (p - 1) := by
  calc (1 - Q ^ (p - 1)).totalDegree
      ≤ max (1 : MvPolynomial σ (ZMod p)).totalDegree (Q ^ (p - 1)).totalDegree :=
        totalDegree_sub _ _
    _ ≤ (Q ^ (p - 1)).totalDegree := by simp
    _ ≤ (p - 1) * Q.totalDegree := totalDegree_pow _ _
    _ ≤ (p - 1) * (p - 1) := Nat.mul_le_mul_left _ hQ

private lemma eval_linear_pow {ι : Type*} [DecidableEq ι] {p : ℕ} [Fact p.Prime]
    (J : Finset ι) (a : ι → ZMod p) (c : J → ZMod p) :
    eval c (∑ j : J, C (a j.1) * (X j : MvPolynomial J (ZMod p)) ^ (p - 1)) =
      ∑ i ∈ suppOf J c, a i := by
  rw [map_sum]
  have hterm : ∀ j : J,
      eval c (C (a j.1) * (X j : MvPolynomial J (ZMod p)) ^ (p - 1)) =
        if c j ≠ 0 then a j.1 else 0 := by
    intro j
    rw [map_mul, eval_C, map_pow, eval_X, ZMod.pow_card_sub_one]
    by_cases hcj : c j = 0 <;> simp [hcj]
  simp_rw [hterm]
  rw [← Finset.sum_filter]
  dsimp only [suppOf]
  rw [Finset.sum_map]
  rfl

private lemma cw1 {ι : Type*} [DecidableEq ι] {p : ℕ} [Fact p.Prime]
    (v : ι → ZMod p × ZMod p) (J : Finset ι) (hJ : 2 * p - 1 ≤ J.card) :
    (∑ I ∈ J.powerset, if ∑ i ∈ I, v i = 0 then (-1 : ZMod p) ^ I.card else 0) = 0 := by
  have hp : p.Prime := Fact.out
  have hp1_pos : 0 < p - 1 := Nat.sub_pos_of_lt hp.one_lt
  let P₁ : MvPolynomial J (ZMod p) := ∑ j : J, C (v j.1).1 * X j ^ (p - 1)
  let P₂ : MvPolynomial J (ZMod p) := ∑ j : J, C (v j.1).2 * X j ^ (p - 1)
  let F : MvPolynomial J (ZMod p) := (1 - P₁ ^ (p - 1)) * (1 - P₂ ^ (p - 1))
  have hdeg : F.totalDegree < (Fintype.card (ZMod p) - 1) * Fintype.card J := by
    rw [ZMod.card, Fintype.card_coe]
    calc F.totalDegree
        ≤ (1 - P₁ ^ (p - 1)).totalDegree + (1 - P₂ ^ (p - 1)).totalDegree :=
          totalDegree_mul _ _
      _ ≤ (p - 1) * (p - 1) + (p - 1) * (p - 1) :=
          Nat.add_le_add (totalDegree_indicator_le P₁ (totalDegree_linear_pow _))
            (totalDegree_indicator_le P₂ (totalDegree_linear_pow _))
      _ = (p - 1) * (2 * (p - 1)) := by ring
      _ < (p - 1) * J.card := Nat.mul_lt_mul_of_pos_left (by omega) hp1_pos
  have hsum0 : (∑ c : J → ZMod p, eval c F) = 0 := F.sum_eval_eq_zero hdeg
  have heval : ∀ c : J → ZMod p,
      eval c F = if ∑ i ∈ suppOf J c, v i = 0 then (1 : ZMod p) else 0 := by
    intro c
    dsimp only [F, P₁, P₂]
    rw [map_mul, map_sub, map_sub, map_one, map_pow, map_pow,
      eval_linear_pow J (fun i => (v i).1) c, eval_linear_pow J (fun i => (v i).2) c]
    have hfst : (∑ i ∈ suppOf J c, (v i).1) = (∑ i ∈ suppOf J c, v i).1 :=
      Prod.fst_sum.symm
    have hsnd : (∑ i ∈ suppOf J c, (v i).2) = (∑ i ∈ suppOf J c, v i).2 :=
      Prod.snd_sum.symm
    rw [hfst, hsnd, ZMod.pow_card_sub_one, ZMod.pow_card_sub_one]
    have hzero_iff : ∑ i ∈ suppOf J c, v i = 0 ↔
        (∑ i ∈ suppOf J c, v i).1 = 0 ∧ (∑ i ∈ suppOf J c, v i).2 = 0 :=
      Prod.ext_iff
    by_cases h1 : (∑ i ∈ suppOf J c, v i).1 = 0 <;>
      by_cases h2 : (∑ i ∈ suppOf J c, v i).2 = 0 <;>
      simp [hzero_iff, h1, h2]
  simp_rw [heval] at hsum0
  rw [sum_over_suppOf J (fun I => if ∑ i ∈ I, v i = 0 then (1 : ZMod p) else 0)] at hsum0
  simpa only [mul_ite, mul_one, mul_zero] using hsum0

private lemma cw2 {ι : Type*} [DecidableEq ι] {p : ℕ} [Fact p.Prime]
    (v : ι → ZMod p × ZMod p) (J : Finset ι) (hJ : 3 * p - 2 ≤ J.card) (r : ZMod p) :
    (∑ I ∈ J.powerset,
      if (I.card : ZMod p) = r ∧ ∑ i ∈ I, v i = 0 then (-1 : ZMod p) ^ I.card else 0) = 0 := by
  have hp : p.Prime := Fact.out
  have hp1_pos : 0 < p - 1 := Nat.sub_pos_of_lt hp.one_lt
  let P₀ : MvPolynomial J (ZMod p) := ∑ j : J, C (1 : ZMod p) * X j ^ (p - 1)
  let P₁ : MvPolynomial J (ZMod p) := ∑ j : J, C (v j.1).1 * X j ^ (p - 1)
  let P₂ : MvPolynomial J (ZMod p) := ∑ j : J, C (v j.1).2 * X j ^ (p - 1)
  let F : MvPolynomial J (ZMod p) :=
    (1 - (P₀ - C r) ^ (p - 1)) * ((1 - P₁ ^ (p - 1)) * (1 - P₂ ^ (p - 1)))
  have hP0_deg : (P₀ - C r).totalDegree ≤ p - 1 := by
    refine (totalDegree_sub _ _).trans (max_le (totalDegree_linear_pow _) ?_)
    rw [totalDegree_C]
    exact Nat.zero_le _
  have hdeg : F.totalDegree < (Fintype.card (ZMod p) - 1) * Fintype.card J := by
    rw [ZMod.card, Fintype.card_coe]
    calc F.totalDegree
        ≤ (1 - (P₀ - C r) ^ (p - 1)).totalDegree +
            ((1 - P₁ ^ (p - 1)) * (1 - P₂ ^ (p - 1))).totalDegree := totalDegree_mul _ _
      _ ≤ (1 - (P₀ - C r) ^ (p - 1)).totalDegree +
            ((1 - P₁ ^ (p - 1)).totalDegree + (1 - P₂ ^ (p - 1)).totalDegree) :=
          Nat.add_le_add_left (totalDegree_mul _ _) _
      _ ≤ (p - 1) * (p - 1) + ((p - 1) * (p - 1) + (p - 1) * (p - 1)) :=
          Nat.add_le_add (totalDegree_indicator_le _ hP0_deg)
            (Nat.add_le_add (totalDegree_indicator_le _ (totalDegree_linear_pow _))
              (totalDegree_indicator_le _ (totalDegree_linear_pow _)))
      _ = (p - 1) * (3 * (p - 1)) := by ring
      _ < (p - 1) * J.card := Nat.mul_lt_mul_of_pos_left (by omega) hp1_pos
  have hsum0 : (∑ c : J → ZMod p, eval c F) = 0 := F.sum_eval_eq_zero hdeg
  have heval : ∀ c : J → ZMod p,
      eval c F =
        if ((suppOf J c).card : ZMod p) = r ∧ ∑ i ∈ suppOf J c, v i = 0
        then (1 : ZMod p) else 0 := by
    intro c
    dsimp only [F, P₀, P₁, P₂]
    rw [map_mul, map_mul, map_sub, map_sub, map_sub, map_one, map_pow, map_pow, map_pow,
      map_sub, eval_C, eval_linear_pow J (fun _ => (1 : ZMod p)) c,
      eval_linear_pow J (fun i => (v i).1) c, eval_linear_pow J (fun i => (v i).2) c]
    have hcard : (∑ _i ∈ suppOf J c, (1 : ZMod p)) = ((suppOf J c).card : ZMod p) := by simp
    have hfst : (∑ i ∈ suppOf J c, (v i).1) = (∑ i ∈ suppOf J c, v i).1 :=
      Prod.fst_sum.symm
    have hsnd : (∑ i ∈ suppOf J c, (v i).2) = (∑ i ∈ suppOf J c, v i).2 :=
      Prod.snd_sum.symm
    rw [hcard, hfst, hsnd, ZMod.pow_card_sub_one, ZMod.pow_card_sub_one, ZMod.pow_card_sub_one]
    have hzero_iff : ∑ i ∈ suppOf J c, v i = 0 ↔
        (∑ i ∈ suppOf J c, v i).1 = 0 ∧ (∑ i ∈ suppOf J c, v i).2 = 0 :=
      Prod.ext_iff
    have hr_iff : ((suppOf J c).card : ZMod p) - r = 0 ↔ ((suppOf J c).card : ZMod p) = r :=
      sub_eq_zero
    by_cases h0 : ((suppOf J c).card : ZMod p) = r <;>
      by_cases h1 : (∑ i ∈ suppOf J c, v i).1 = 0 <;>
      by_cases h2 : (∑ i ∈ suppOf J c, v i).2 = 0 <;>
      simp [hzero_iff, hr_iff, h0, h1, h2]
  simp_rw [heval] at hsum0
  rw [sum_over_suppOf J (fun I =>
    if (I.card : ZMod p) = r ∧ ∑ i ∈ I, v i = 0 then (1 : ZMod p) else 0)] at hsum0
  simpa only [mul_ite, mul_one, mul_zero] using hsum0

private def zeroSumCount {ι : Type*} [DecidableEq ι] {p : ℕ}
    (v : ι → ZMod p × ZMod p) (X : Finset ι) (k : ℕ) : ℕ :=
  (X.powerset.filter (fun I => I.card = k ∧ ∑ i ∈ I, v i = 0)).card

private def As {ι : Type*} [DecidableEq ι] {p : ℕ}
    (v : ι → ZMod p × ZMod p) (X : Finset ι) (s : ℕ) : ZMod p :=
  (-1 : ZMod p) ^ (4 * p - 3 - s) * (zeroSumCount v X (4 * p - 3 - s) : ZMod p)

private lemma double_count_cw1 {ι : Type*} [DecidableEq ι] {p : ℕ} [Fact p.Prime]
    (hp3 : 3 ≤ p) (v : ι → ZMod p × ZMod p) (X : Finset ι) (hX : X.card = 4 * p - 3)
    (r : ℕ) (hr : r ≤ 2 * p - 2) :
    (∑ s ∈ Finset.range (4 * p - 2), (s.choose r : ZMod p) * As v X s) = 0 := by
  have hsumK : (∑ K ∈ X.powersetCard r,
      ∑ I ∈ (X \ K).powerset, if ∑ i ∈ I, v i = 0 then (-1 : ZMod p) ^ I.card else 0) = 0 := by
    refine Finset.sum_eq_zero fun K hK => ?_
    have hK_sub : K ⊆ X := (Finset.mem_powersetCard.mp hK).1
    have hK_card : K.card = r := (Finset.mem_powersetCard.mp hK).2
    have hXK_card : 2 * p - 1 ≤ (X \ K).card := by
      rw [Finset.card_sdiff_of_subset hK_sub, hX, hK_card]
      omega
    exact cw1 v (X \ K) hXK_card
  have hrewrite : ∀ K ∈ X.powersetCard r,
      (∑ I ∈ (X \ K).powerset, if ∑ i ∈ I, v i = 0 then (-1 : ZMod p) ^ I.card else 0) =
      ∑ I ∈ X.powerset,
        if K ∈ (X \ I).powersetCard r then
          (if ∑ i ∈ I, v i = 0 then (-1 : ZMod p) ^ I.card else 0)
        else 0 := by
    intro K hK
    have hK_sub : K ⊆ X := (Finset.mem_powersetCard.mp hK).1
    have hK_card : K.card = r := (Finset.mem_powersetCard.mp hK).2
    have hfilt : X.powerset.filter (fun I => K ∈ (X \ I).powersetCard r) = (X \ K).powerset := by
      ext I
      simp only [Finset.mem_filter, Finset.mem_powerset, Finset.mem_powersetCard, hK_card,
        and_true, Finset.subset_sdiff]
      exact ⟨fun ⟨hIX, _, hKI⟩ => ⟨hIX, hKI.symm⟩, fun ⟨hIX, hIK⟩ => ⟨hIX, hK_sub, hIK.symm⟩⟩
    conv_rhs => rw [← Finset.sum_filter]
    rw [hfilt]
  rw [Finset.sum_congr rfl hrewrite, Finset.sum_comm] at hsumK
  have hinner : ∀ I ∈ X.powerset,
      (∑ K ∈ X.powersetCard r,
        if K ∈ (X \ I).powersetCard r then
          (if ∑ i ∈ I, v i = 0 then (-1 : ZMod p) ^ I.card else 0)
        else 0) =
      (((4 * p - 3 - I.card).choose r : ℕ) : ZMod p) *
        (if ∑ i ∈ I, v i = 0 then (-1 : ZMod p) ^ I.card else 0) := by
    intro I hI
    have hIX : I ⊆ X := Finset.mem_powerset.mp hI
    have hsub : (X \ I).powersetCard r ⊆ X.powersetCard r :=
      Finset.powersetCard_mono Finset.sdiff_subset
    rw [← Finset.sum_filter, Finset.filter_mem_eq_inter, Finset.inter_eq_right.mpr hsub,
      Finset.sum_const, nsmul_eq_mul, Finset.card_powersetCard,
      Finset.card_sdiff_of_subset hIX, hX]
  rw [Finset.sum_congr rfl hinner] at hsumK
  have hmaps : ∀ I ∈ X.powerset, 4 * p - 3 - I.card ∈ Finset.range (4 * p - 2) := by
    intro I hI
    rw [Finset.mem_range]
    have : I.card ≤ 4 * p - 3 := hX ▸ Finset.card_le_card (Finset.mem_powerset.mp hI)
    omega
  rw [← Finset.sum_fiberwise_of_maps_to hmaps] at hsumK
  have hfib : ∀ s ∈ Finset.range (4 * p - 2),
      (∑ I ∈ X.powerset.filter (fun I => 4 * p - 3 - I.card = s),
        (((4 * p - 3 - I.card).choose r : ℕ) : ZMod p) *
          (if ∑ i ∈ I, v i = 0 then (-1 : ZMod p) ^ I.card else 0)) =
      (s.choose r : ZMod p) * As v X s := by
    intro s hs
    have hs_le : s ≤ 4 * p - 3 := by
      have := Finset.mem_range.mp hs
      omega
    have hfilt_eq : X.powerset.filter (fun I => 4 * p - 3 - I.card = s) =
        X.powerset.filter (fun I => I.card = 4 * p - 3 - s) := by
      ext I
      simp only [Finset.mem_filter, Finset.mem_powerset]
      refine and_congr_right fun hIX => ?_
      have hle : I.card ≤ 4 * p - 3 := hX ▸ Finset.card_le_card hIX
      omega
    rw [hfilt_eq]
    have hcongr : (∑ I ∈ X.powerset.filter (fun I => I.card = 4 * p - 3 - s),
        (((4 * p - 3 - I.card).choose r : ℕ) : ZMod p) *
          (if ∑ i ∈ I, v i = 0 then (-1 : ZMod p) ^ I.card else 0)) =
        ∑ I ∈ X.powerset.filter (fun I => I.card = 4 * p - 3 - s),
          if ∑ i ∈ I, v i = 0 then
            (s.choose r : ZMod p) * (-1 : ZMod p) ^ (4 * p - 3 - s)
          else 0 := by
      refine Finset.sum_congr rfl fun I hI => ?_
      have hcard : I.card = 4 * p - 3 - s := (Finset.mem_filter.mp hI).2
      have hsub : 4 * p - 3 - I.card = s := by omega
      rw [hsub, hcard]
      split_ifs <;> simp
    rw [hcongr, ← Finset.sum_filter, Finset.filter_filter, Finset.sum_const, nsmul_eq_mul]
    dsimp only [As, zeroSumCount]
    ring
  rw [Finset.sum_congr rfl hfib] at hsumK
  exact hsumK

private lemma choose_two_p_sub_two_mod {p : ℕ} [Fact p.Prime] (hp3 : 3 ≤ p) (n : ℕ) :
    ((n.choose (2 * p - 2) : ℕ) : ZMod p) =
      (((n % p).choose (p - 2) : ℕ) : ZMod p) * (((n / p : ℕ) : ZMod p)) := by
  have hp_pos : 0 < p := by omega
  have hmod : (2 * p - 2) % p = p - 2 := by
    have heq : 2 * p - 2 = (p - 2) + p * 1 := by omega
    rw [heq, Nat.add_mul_mod_self_left]
    exact Nat.mod_eq_of_lt (by omega)
  have hdiv : (2 * p - 2) / p = 1 := by
    have heq : 2 * p - 2 = (p - 2) + p * 1 := by omega
    rw [heq, Nat.add_mul_div_left _ _ hp_pos, Nat.div_eq_of_lt (by omega), zero_add]
  have hlucas := Choose.choose_modEq_choose_mod_mul_choose_div_nat (n := n) (k := 2 * p - 2) (p := p)
  rw [hmod, hdiv, Nat.choose_one_right] at hlucas
  have hcast : ((n.choose (2 * p - 2) : ℕ) : ZMod p) =
      ((((n % p).choose (p - 2) * (n / p) : ℕ)) : ZMod p) :=
    (ZMod.natCast_eq_natCast_iff _ _ p).mpr hlucas
  rw [hcast, Nat.cast_mul]

private lemma pascal_lucas_five_terms {ι : Type*} [DecidableEq ι] {p : ℕ} [Fact p.Prime]
    (hp3 : 3 ≤ p) (v : ι → ZMod p × ZMod p) (X : Finset ι) (hX : X.card = 4 * p - 3) :
    As v X (2 * p - 3) - As v X (2 * p - 2) + 2 * As v X (3 * p - 3) -
      2 * As v X (3 * p - 2) + 3 * As v X (4 * p - 3) = 0 := by
  have h1 := double_count_cw1 hp3 v X hX (2 * p - 3) (by omega)
  have h2 := double_count_cw1 hp3 v X hX (2 * p - 2) (le_rfl)
  have hadd : (∑ s ∈ Finset.range (4 * p - 2),
      (((s + 1).choose (2 * p - 2) : ℕ) : ZMod p) * As v X s) = 0 := by
    have hterm : ∀ s, (((s + 1).choose (2 * p - 2) : ℕ) : ZMod p) * As v X s =
        (s.choose (2 * p - 3) : ZMod p) * As v X s +
          (s.choose (2 * p - 2) : ZMod p) * As v X s := by
      intro s
      have hpas : (s + 1).choose (2 * p - 2) = s.choose (2 * p - 3) + s.choose (2 * p - 2) := by
        have hk_eq : 2 * p - 2 = (2 * p - 3) + 1 := by omega
        rw [hk_eq]
        exact Nat.choose_succ_succ s (2 * p - 3)
      rw [hpas, Nat.cast_add, add_mul]
    simp_rw [hterm]
    rw [Finset.sum_add_distrib, h1, h2, add_zero]
  let S₅ : Finset ℕ := {2 * p - 3, 2 * p - 2, 3 * p - 3, 3 * p - 2, 4 * p - 3}
  have hS₅_sub : S₅ ⊆ Finset.range (4 * p - 2) := by
    intro s hs
    simp only [S₅, Finset.mem_insert, Finset.mem_singleton] at hs
    rw [Finset.mem_range]
    rcases hs with rfl | rfl | rfl | rfl | rfl <;> omega
  have hzero_outside : ∀ s ∈ Finset.range (4 * p - 2), s ∉ S₅ →
      (((s + 1).choose (2 * p - 2) : ℕ) : ZMod p) * As v X s = 0 := by
    intro s hs hnot
    suffices h0 : (((s + 1).choose (2 * p - 2) : ℕ) : ZMod p) = 0 by rw [h0, zero_mul]
    rw [choose_two_p_sub_two_mod hp3 (s + 1)]
    have hdiv_eq : p * ((s + 1) / p) + (s + 1) % p = s + 1 := Nat.div_add_mod (s + 1) p
    have hrm_lt : (s + 1) % p < p := Nat.mod_lt (s + 1) (by omega)
    have hs_lt : s < 4 * p - 2 := Finset.mem_range.mp hs
    generalize (s + 1) % p = rm at hdiv_eq hrm_lt ⊢
    generalize (s + 1) / p = qd at hdiv_eq ⊢
    by_cases hlt : rm < p - 2
    · rw [Nat.choose_eq_zero_of_lt hlt, Nat.cast_zero, zero_mul]
    · by_cases hq0 : qd = 0
      · rw [hq0, Nat.cast_zero, mul_zero]
      · exfalso
        apply hnot
        simp only [S₅, Finset.mem_insert, Finset.mem_singleton]
        have hrm_cases : rm = p - 2 ∨ rm = p - 1 := by omega
        rcases hrm_cases with hrm2 | hrm1
        · have hq_le3 : qd ≤ 3 := by
            by_contra! hq4
            have : p * 4 ≤ p * qd := Nat.mul_le_mul_left p hq4
            omega
          have hq_cases : qd = 1 ∨ qd = 2 ∨ qd = 3 := by omega
          rcases hq_cases with rfl | rfl | rfl
          · left; omega
          · right; right; left; omega
          · right; right; right; right; omega
        · have hq_le2 : qd ≤ 2 := by
            by_contra! hq3
            have : p * 3 ≤ p * qd := Nat.mul_le_mul_left p hq3
            omega
          have hq_cases : qd = 1 ∨ qd = 2 := by omega
          rcases hq_cases with rfl | rfl
          · right; left; omega
          · right; right; right; left; omega
  rw [← Finset.sum_subset hS₅_sub hzero_outside] at hadd
  have hm1 : 2 * p - 3 ∉ ({2 * p - 2, 3 * p - 3, 3 * p - 2, 4 * p - 3} : Finset ℕ) := by
    simp only [Finset.mem_insert, Finset.mem_singleton]; omega
  have hm2 : 2 * p - 2 ∉ ({3 * p - 3, 3 * p - 2, 4 * p - 3} : Finset ℕ) := by
    simp only [Finset.mem_insert, Finset.mem_singleton]; omega
  have hm3 : 3 * p - 3 ∉ ({3 * p - 2, 4 * p - 3} : Finset ℕ) := by
    simp only [Finset.mem_insert, Finset.mem_singleton]; omega
  have hm4 : 3 * p - 2 ∉ ({4 * p - 3} : Finset ℕ) := by
    simp only [Finset.mem_singleton]; omega
  dsimp only [S₅] at hadd
  rw [Finset.sum_insert hm1, Finset.sum_insert hm2, Finset.sum_insert hm3,
    Finset.sum_insert hm4, Finset.sum_singleton] at hadd
  have hc_eval : ∀ q r : ℕ, r < p →
      ((((r + p * q).choose (2 * p - 2) : ℕ) : ZMod p)) =
        ((r.choose (p - 2) : ℕ) : ZMod p) * (q : ZMod p) := by
    intro q r hr
    rw [choose_two_p_sub_two_mod hp3 (r + p * q)]
    have h1 : (r + p * q) % p = r := by
      rw [Nat.add_mul_mod_self_left, Nat.mod_eq_of_lt hr]
    have h2 : (r + p * q) / p = q := by
      rw [Nat.add_mul_div_left _ _ (by omega), Nat.div_eq_of_lt hr, zero_add]
    rw [h1, h2]
  have hp1_choose : (((p - 1).choose (p - 2) : ℕ) : ZMod p) = -1 := by
    have hch : (p - 1).choose (p - 2) = p - 1 := by
      have : p - 1 = (p - 2) + 1 := by omega
      rw [this, Nat.choose_succ_self_right]
    rw [hch, Nat.cast_sub (by omega)]
    simp
  have hv1 : ((((2 * p - 3 + 1).choose (2 * p - 2) : ℕ) : ZMod p)) = 1 := by
    rw [show 2 * p - 3 + 1 = (p - 2) + p * 1 by omega, hc_eval 1 (p - 2) (by omega),
      Nat.choose_self]
    simp
  have hv2 : ((((2 * p - 2 + 1).choose (2 * p - 2) : ℕ) : ZMod p)) = -1 := by
    rw [show 2 * p - 2 + 1 = (p - 1) + p * 1 by omega, hc_eval 1 (p - 1) (by omega),
      hp1_choose]
    simp
  have hv3 : ((((3 * p - 3 + 1).choose (2 * p - 2) : ℕ) : ZMod p)) = 2 := by
    rw [show 3 * p - 3 + 1 = (p - 2) + p * 2 by omega, hc_eval 2 (p - 2) (by omega),
      Nat.choose_self]
    norm_num
  have hv4 : ((((3 * p - 2 + 1).choose (2 * p - 2) : ℕ) : ZMod p)) = -2 := by
    rw [show 3 * p - 2 + 1 = (p - 1) + p * 2 by omega, hc_eval 2 (p - 1) (by omega),
      hp1_choose]
    ring
  have hv5 : ((((4 * p - 3 + 1).choose (2 * p - 2) : ℕ) : ZMod p)) = 3 := by
    rw [show 4 * p - 3 + 1 = (p - 2) + p * 3 by omega, hc_eval 3 (p - 2) (by omega),
      Nat.choose_self]
    norm_num
  rw [hv1, hv2, hv3, hv4, hv5] at hadd
  linear_combination hadd

private lemma neg_one_pow_even {R : Type*} [CommRing R] {k : ℕ} (hk : k % 2 = 0) :
    (-1 : R) ^ k = 1 := by
  have heq : k = 2 * (k / 2) := by omega
  rw [heq, pow_mul]
  norm_num

private lemma neg_one_pow_odd {R : Type*} [CommRing R] {k : ℕ} (hk : k % 2 = 1) :
    (-1 : R) ^ k = -1 := by
  have heq : k = 2 * (k / 2) + 1 := by omega
  rw [heq, pow_succ, pow_mul]
  norm_num

private lemma kemnitz_prime_odd {ι : Type*} [DecidableEq ι] {p : ℕ} [Fact p.Prime]
    (hp3 : 3 ≤ p) (v : ι → ZMod p × ZMod p) (X : Finset ι) (hX : X.card = 4 * p - 3) :
    ∃ I ⊆ X, I.card = p ∧ ∑ i ∈ I, v i = 0 := by
  have hp : p.Prime := Fact.out
  have hp_odd : p % 2 = 1 := hp.eq_two_or_odd.resolve_left (by omega)
  by_contra h_none
  push Not at h_none
  have hNp0 : zeroSumCount v X p = 0 := by
    dsimp only [zeroSumCount]
    rw [Finset.card_eq_zero, Finset.filter_eq_empty_iff]
    intro I hI
    rintro ⟨hcard, hsum⟩
    exact h_none I (Finset.mem_powerset.mp hI) hcard hsum
  -- Key lemma: any Y ⊆ X with 3p - 2 ≤ Y.card < 3p has ≡ -1 (mod p) zero-sum subsets of size 2p
  have hY_2p : ∀ Y ⊆ X, 3 * p - 2 ≤ Y.card → Y.card < 3 * p →
      ((zeroSumCount v Y (2 * p) : ℕ) : ZMod p) = -1 := by
    intro Y hYX hY_ge hY_lt
    have hcw := cw2 v Y hY_ge 0
    have hsplit : Y.powerset.filter (fun I => (I.card : ZMod p) = 0 ∧ ∑ i ∈ I, v i = 0) =
        insert ∅ (Y.powerset.filter (fun I => I.card = 2 * p ∧ ∑ i ∈ I, v i = 0)) := by
      ext I
      simp only [Finset.mem_filter, Finset.mem_powerset, Finset.mem_insert,
        ZMod.natCast_eq_zero_iff]
      constructor
      · rintro ⟨hIY, ⟨hdvd, hsum⟩⟩
        have hI_lt : I.card < 3 * p := lt_of_le_of_lt (Finset.card_le_card hIY) hY_lt
        rcases hdvd with ⟨q, hq⟩
        have hq_lt3 : q < 3 := by
          by_contra! hq3
          have : p * 3 ≤ p * q := Nat.mul_le_mul_left p hq3
          omega
        have hq_cases : q = 0 ∨ q = 1 ∨ q = 2 := by omega
        rcases hq_cases with rfl | rfl | rfl
        · left
          exact Finset.card_eq_zero.mp (by simpa using hq)
        · exfalso
          exact h_none I (hIY.trans hYX) (by simpa using hq) hsum
        · right
          exact ⟨hIY, by omega, hsum⟩
      · rintro (rfl | ⟨hIY, hcard, hsum⟩)
        · exact ⟨Finset.empty_subset Y, ⟨dvd_zero p, Finset.sum_empty⟩⟩
        · exact ⟨hIY, ⟨⟨2, by omega⟩, hsum⟩⟩
    have hempty_not : (∅ : Finset ι) ∉
        Y.powerset.filter (fun I => I.card = 2 * p ∧ ∑ i ∈ I, v i = 0) := by
      simp only [Finset.mem_filter, Finset.card_empty]
      rintro ⟨_, h0, _⟩
      omega
    rw [← Finset.sum_filter, hsplit, Finset.sum_insert hempty_not, Finset.card_empty, pow_zero] at hcw
    have hcongr : (∑ x ∈ Y.powerset.filter (fun I => I.card = 2 * p ∧ ∑ i ∈ I, v i = 0),
        (-1 : ZMod p) ^ x.card) =
        ∑ _x ∈ Y.powerset.filter (fun I => I.card = 2 * p ∧ ∑ i ∈ I, v i = 0), (1 : ZMod p) := by
      refine Finset.sum_congr rfl fun I hI => ?_
      rw [(Finset.mem_filter.mp hI).2.1, neg_one_pow_even (by omega)]
    rw [hcongr, Finset.sum_const, nsmul_eq_mul, mul_one] at hcw
    dsimp only [zeroSumCount]
    linear_combination hcw
  -- Consequence 1: N_{3p} = 0
  have hN3p0 : zeroSumCount v X (3 * p) = 0 := by
    dsimp only [zeroSumCount]
    rw [Finset.card_eq_zero, Finset.filter_eq_empty_iff]
    intro I₀ hI₀ ⟨hI₀_card, hI₀_sum⟩
    have hI₀X : I₀ ⊆ X := Finset.mem_powerset.mp hI₀
    have hI₀_ne : I₀.Nonempty := Finset.card_pos.mp (by omega)
    obtain ⟨x, hx⟩ := hI₀_ne
    let Y := I₀.erase x
    have hYX : Y ⊆ X := (Finset.erase_subset x I₀).trans hI₀X
    have hY_card : Y.card = 3 * p - 1 := by
      rw [Finset.card_erase_of_mem hx, hI₀_card]
    have hY_cnt := hY_2p Y hYX (by omega) (by omega)
    have hne0 : (-1 : ZMod p) ≠ 0 := neg_ne_zero.mpr one_ne_zero
    have hcnt_ne0 : zeroSumCount v Y (2 * p) ≠ 0 := by
      intro h0
      rw [h0, Nat.cast_zero] at hY_cnt
      exact hne0 hY_cnt.symm
    obtain ⟨I, hI⟩ := Finset.card_pos.mp (Nat.pos_of_ne_zero hcnt_ne0)
    rcases Finset.mem_filter.mp hI with ⟨hIY, hI_card, hI_sum⟩
    have hII₀ : I ⊆ I₀ := (Finset.mem_powerset.mp hIY).trans (Finset.erase_subset x I₀)
    let K := I₀ \ I
    have hKX : K ⊆ X := Finset.sdiff_subset.trans hI₀X
    have hK_card : K.card = p := by
      rw [Finset.card_sdiff_of_subset hII₀, hI₀_card, hI_card]
      omega
    have hK_sum : ∑ i ∈ K, v i = 0 := by
      have hunion : K ∪ I = I₀ := Finset.sdiff_union_of_subset hII₀
      have hdisj : Disjoint K I := sdiff_disjoint
      have hsum_u : ∑ i ∈ K ∪ I, v i = (∑ i ∈ K, v i) + (∑ i ∈ I, v i) :=
        Finset.sum_union hdisj
      rw [hunion, hI₀_sum, hI_sum, add_zero] at hsum_u
      exact hsum_u.symm
    exact h_none K hKX hK_card hK_sum
  -- Consequence 2: (N_{2p} : ZMod p) = -1
  have hN2p : (zeroSumCount v X (2 * p) : ZMod p) = -1 := by
    have hcw := cw2 v X (by omega) 0
    have hsplit : X.powerset.filter (fun I => (I.card : ZMod p) = 0 ∧ ∑ i ∈ I, v i = 0) =
        insert ∅ (X.powerset.filter (fun I => I.card = 2 * p ∧ ∑ i ∈ I, v i = 0)) := by
      ext I
      simp only [Finset.mem_filter, Finset.mem_powerset, Finset.mem_insert,
        ZMod.natCast_eq_zero_iff]
      constructor
      · rintro ⟨hIX, ⟨hdvd, hsum⟩⟩
        have hI_le : I.card ≤ 4 * p - 3 := hX ▸ Finset.card_le_card hIX
        rcases hdvd with ⟨q, hq⟩
        have hq_lt4 : q < 4 := by
          by_contra! hq4
          have : p * 4 ≤ p * q := Nat.mul_le_mul_left p hq4
          omega
        have hq_cases : q = 0 ∨ q = 1 ∨ q = 2 ∨ q = 3 := by omega
        rcases hq_cases with rfl | rfl | rfl | rfl
        · left
          exact Finset.card_eq_zero.mp (by simpa using hq)
        · exfalso
          exact h_none I hIX (by simpa using hq) hsum
        · right
          exact ⟨hIX, by omega, hsum⟩
        · exfalso
          have hmem3 : I ∈ X.powerset.filter (fun J => J.card = 3 * p ∧ ∑ i ∈ J, v i = 0) := by
            simp only [Finset.mem_filter, Finset.mem_powerset]
            exact ⟨hIX, by omega, hsum⟩
          have hpos : 0 < zeroSumCount v X (3 * p) := Finset.card_pos.mpr ⟨I, hmem3⟩
          omega
      · rintro (rfl | ⟨hIX, hcard, hsum⟩)
        · exact ⟨Finset.empty_subset X, ⟨dvd_zero p, Finset.sum_empty⟩⟩
        · exact ⟨hIX, ⟨⟨2, by omega⟩, hsum⟩⟩
    have hempty_not : (∅ : Finset ι) ∉
        X.powerset.filter (fun I => I.card = 2 * p ∧ ∑ i ∈ I, v i = 0) := by
      simp only [Finset.mem_filter, Finset.card_empty]
      rintro ⟨_, h0, _⟩
      omega
    rw [← Finset.sum_filter, hsplit, Finset.sum_insert hempty_not, Finset.card_empty, pow_zero] at hcw
    have hcongr : (∑ x ∈ X.powerset.filter (fun I => I.card = 2 * p ∧ ∑ i ∈ I, v i = 0),
        (-1 : ZMod p) ^ x.card) =
        ∑ _x ∈ X.powerset.filter (fun I => I.card = 2 * p ∧ ∑ i ∈ I, v i = 0), (1 : ZMod p) := by
      refine Finset.sum_congr rfl fun I hI => ?_
      rw [(Finset.mem_filter.mp hI).2.1, neg_one_pow_even (by omega)]
    rw [hcongr, Finset.sum_const, nsmul_eq_mul, mul_one] at hcw
    dsimp only [zeroSumCount]
    linear_combination hcw
  -- Consequence 3: (N_{p - 1} : ZMod p) = (N_{3p - 1} : ZMod p)
  have hNp1_eq_N3p1 :
      (zeroSumCount v X (p - 1) : ZMod p) = (zeroSumCount v X (3 * p - 1) : ZMod p) := by
    let F_p1 := X.powerset.filter (fun I => I.card = p - 1 ∧ ∑ i ∈ I, v i = 0)
    let F_3p1 := X.powerset.filter (fun U => U.card = 3 * p - 1 ∧ ∑ i ∈ U, v i = 0)
    let G : Finset ι → Finset (Finset ι) := fun Y =>
      Y.powerset.filter (fun I₂ => I₂.card = 2 * p ∧ ∑ i ∈ I₂, v i = 0)
    let Lset := F_p1.sigma (fun I₁ => G (X \ I₁))
    let Rset := F_3p1.sigma (fun U => G U)
    have hbij : Lset.card = Rset.card := by
      refine Finset.card_bij (fun x _ => ⟨x.1 ∪ x.2, x.2⟩) ?_ ?_ ?_
      · rintro ⟨I₁, I₂⟩ hx
        simp only [Lset, F_p1, G, Finset.mem_sigma, Finset.mem_filter, Finset.mem_powerset] at hx
        rcases hx with ⟨⟨hI₁X, hI₁_card, hI₁_sum⟩, ⟨hI₂_sdiff, hI₂_card, hI₂_sum⟩⟩
        have hdisj : Disjoint I₁ I₂ :=
          (Finset.subset_sdiff.mp hI₂_sdiff).2.symm
        have hI₂X : I₂ ⊆ X := (Finset.subset_sdiff.mp hI₂_sdiff).1
        simp only [Rset, F_3p1, G, Finset.mem_sigma, Finset.mem_filter, Finset.mem_powerset]
        refine ⟨⟨Finset.union_subset hI₁X hI₂X, ?_, ?_⟩,
          ⟨Finset.subset_union_right, hI₂_card, hI₂_sum⟩⟩
        · rw [Finset.card_union_of_disjoint hdisj, hI₁_card, hI₂_card]
          omega
        · rw [Finset.sum_union hdisj, hI₁_sum, hI₂_sum, add_zero]
      · rintro ⟨I₁, I₂⟩ hx ⟨I₁', I₂'⟩ hx' heq
        simp only [Sigma.mk.injEq] at heq
        rcases heq with ⟨hu_eq, h2_eq⟩
        have h2_eq' : I₂ = I₂' := eq_of_heq h2_eq
        subst h2_eq'
        simp only [Lset, G, Finset.mem_sigma, Finset.mem_filter, Finset.mem_powerset] at hx hx'
        have hd1 : Disjoint I₁ I₂ := (Finset.subset_sdiff.mp hx.2.1).2.symm
        have hd2 : Disjoint I₁' I₂ := (Finset.subset_sdiff.mp hx'.2.1).2.symm
        have h1_eq : I₁ = I₁' := by
          have e1 : (I₁ ∪ I₂) \ I₂ = I₁ := Finset.union_sdiff_cancel_right hd1
          have e2 : (I₁' ∪ I₂) \ I₂ = I₁' := Finset.union_sdiff_cancel_right hd2
          rw [← e1, ← e2, hu_eq]
        subst h1_eq
        rfl
      · rintro ⟨U, I₂⟩ hy
        simp only [Rset, F_3p1, G, Finset.mem_sigma, Finset.mem_filter, Finset.mem_powerset] at hy
        rcases hy with ⟨⟨hUX, hU_card, hU_sum⟩, ⟨hI₂U, hI₂_card, hI₂_sum⟩⟩
        let I₁ := U \ I₂
        have hI₁X : I₁ ⊆ X := Finset.sdiff_subset.trans hUX
        have hI₁_card : I₁.card = p - 1 := by
          rw [Finset.card_sdiff_of_subset hI₂U, hU_card, hI₂_card]
          omega
        have hdisj : Disjoint I₁ I₂ := sdiff_disjoint
        have hunion : I₁ ∪ I₂ = U := Finset.sdiff_union_of_subset hI₂U
        have hI₁_sum : ∑ i ∈ I₁, v i = 0 := by
          have hsum_u : ∑ i ∈ I₁ ∪ I₂, v i = (∑ i ∈ I₁, v i) + (∑ i ∈ I₂, v i) :=
            Finset.sum_union hdisj
          rw [hunion, hU_sum, hI₂_sum, add_zero] at hsum_u
          exact hsum_u.symm
        have hI₂_sdiff : I₂ ⊆ X \ I₁ := Finset.subset_sdiff.mpr ⟨hI₂U.trans hUX, hdisj.symm⟩
        refine ⟨⟨I₁, I₂⟩, ?_, ?_⟩
        · simp only [Lset, F_p1, G, Finset.mem_sigma, Finset.mem_filter, Finset.mem_powerset]
          exact ⟨⟨hI₁X, hI₁_card, hI₁_sum⟩, ⟨hI₂_sdiff, hI₂_card, hI₂_sum⟩⟩
        · simp [hunion]
    have hL_cast : (Lset.card : ZMod p) = -(zeroSumCount v X (p - 1) : ZMod p) := by
      dsimp only [Lset]
      rw [Finset.card_sigma, Nat.cast_sum]
      have hterm : ∀ I₁ ∈ F_p1, (((G (X \ I₁)).card : ℕ) : ZMod p) = -1 := by
        intro I₁ hI₁
        rcases Finset.mem_filter.mp hI₁ with ⟨hI₁_pow, hI₁_card, _⟩
        have hI₁X : I₁ ⊆ X := Finset.mem_powerset.mp hI₁_pow
        have hcard_sdiff : (X \ I₁).card = 3 * p - 2 := by
          rw [Finset.card_sdiff_of_subset hI₁X, hX, hI₁_card]
          omega
        exact hY_2p (X \ I₁) Finset.sdiff_subset (by omega) (by omega)
      rw [Finset.sum_congr rfl hterm, Finset.sum_const, nsmul_eq_mul]
      dsimp only [zeroSumCount, F_p1]
      ring
    have hR_cast : (Rset.card : ZMod p) = -(zeroSumCount v X (3 * p - 1) : ZMod p) := by
      dsimp only [Rset]
      rw [Finset.card_sigma, Nat.cast_sum]
      have hterm : ∀ U ∈ F_3p1, (((G U).card : ℕ) : ZMod p) = -1 := by
        intro U hU
        rcases Finset.mem_filter.mp hU with ⟨hU_pow, hU_card, _⟩
        have hUX : U ⊆ X := Finset.mem_powerset.mp hU_pow
        exact hY_2p U hUX (by omega) (by omega)
      rw [Finset.sum_congr rfl hterm, Finset.sum_const, nsmul_eq_mul]
      dsimp only [zeroSumCount, F_3p1]
      ring
    have heq_cast : (Lset.card : ZMod p) = (Rset.card : ZMod p) := congrArg Nat.cast hbij
    rw [hL_cast, hR_cast] at heq_cast
    exact neg_inj.mp heq_cast
  -- Consequence 4: CW2 on X at residue p - 1
  have hcw_p1 :
      (zeroSumCount v X (p - 1) : ZMod p) - (zeroSumCount v X (2 * p - 1) : ZMod p) +
        (zeroSumCount v X (3 * p - 1) : ZMod p) = 0 := by
    have hcw := cw2 v X (by omega) ((p - 1 : ℕ) : ZMod p)
    let F₁ := X.powerset.filter (fun I => I.card = p - 1 ∧ ∑ i ∈ I, v i = 0)
    let F₂ := X.powerset.filter (fun I => I.card = 2 * p - 1 ∧ ∑ i ∈ I, v i = 0)
    let F₃ := X.powerset.filter (fun I => I.card = 3 * p - 1 ∧ ∑ i ∈ I, v i = 0)
    have hsplit :
        X.powerset.filter (fun I => (I.card : ZMod p) = ((p - 1 : ℕ) : ZMod p) ∧ ∑ i ∈ I, v i = 0) =
          F₁ ∪ (F₂ ∪ F₃) := by
      ext I
      simp only [F₁, F₂, F₃, Finset.mem_filter, Finset.mem_powerset, Finset.mem_union]
      constructor
      · rintro ⟨hIX, hmod, hsum⟩
        have hI_le : I.card ≤ 4 * p - 3 := hX ▸ Finset.card_le_card hIX
        have hmeq : Nat.ModEq p I.card (p - 1) :=
          (ZMod.natCast_eq_natCast_iff I.card (p - 1) p).mp hmod
        have hrem : I.card % p = p - 1 := by
          have hp1_mod : (p - 1) % p = p - 1 := Nat.mod_eq_of_lt (by omega)
          change I.card % p = (p - 1) % p at hmeq
          rwa [hp1_mod] at hmeq
        have hdiv := Nat.div_add_mod I.card p
        rw [hrem] at hdiv
        generalize I.card / p = q at hdiv
        have hq_le2 : q ≤ 2 := by
          by_contra! hq3
          have : p * 3 ≤ p * q := Nat.mul_le_mul_left p hq3
          omega
        have hq_cases : q = 0 ∨ q = 1 ∨ q = 2 := by omega
        rcases hq_cases with rfl | rfl | rfl
        · left; exact ⟨hIX, by omega, hsum⟩
        · right; left; exact ⟨hIX, by omega, hsum⟩
        · right; right; exact ⟨hIX, by omega, hsum⟩
      · rintro (⟨hIX, hc, hsum⟩ | ⟨hIX, hc, hsum⟩ | ⟨hIX, hc, hsum⟩)
        · exact ⟨hIX, by rw [hc], hsum⟩
        · refine ⟨hIX, ?_, hsum⟩
          have : 2 * p - 1 = p + (p - 1) := by omega
          rw [hc, this, Nat.cast_add, ZMod.natCast_self, zero_add]
        · refine ⟨hIX, ?_, hsum⟩
          have : 3 * p - 1 = 2 * p + (p - 1) := by omega
          rw [hc, this, Nat.cast_add, Nat.cast_mul, ZMod.natCast_self, mul_zero, zero_add]
    have hd1 : Disjoint F₁ (F₂ ∪ F₃) := by
      rw [Finset.disjoint_left]
      intro I h1 h23
      have hc1 : I.card = p - 1 := (Finset.mem_filter.mp h1).2.1
      rcases Finset.mem_union.mp h23 with h2 | h3
      · have hc2 : I.card = 2 * p - 1 := (Finset.mem_filter.mp h2).2.1
        omega
      · have hc3 : I.card = 3 * p - 1 := (Finset.mem_filter.mp h3).2.1
        omega
    have hd2 : Disjoint F₂ F₃ := by
      rw [Finset.disjoint_left]
      intro I h2 h3
      have hc2 : I.card = 2 * p - 1 := (Finset.mem_filter.mp h2).2.1
      have hc3 : I.card = 3 * p - 1 := (Finset.mem_filter.mp h3).2.1
      omega
    rw [← Finset.sum_filter, hsplit, Finset.sum_union hd1, Finset.sum_union hd2] at hcw
    have hs1 : (∑ I ∈ F₁, (-1 : ZMod p) ^ I.card) = (zeroSumCount v X (p - 1) : ZMod p) := by
      have hc : ∀ I ∈ F₁, (-1 : ZMod p) ^ I.card = 1 := fun I hI => by
        rw [(Finset.mem_filter.mp hI).2.1]
        exact neg_one_pow_even (by omega)
      rw [Finset.sum_congr rfl hc, Finset.sum_const, nsmul_eq_mul, mul_one]
      rfl
    have hs2 : (∑ I ∈ F₂, (-1 : ZMod p) ^ I.card) = -(zeroSumCount v X (2 * p - 1) : ZMod p) := by
      have hc : ∀ I ∈ F₂, (-1 : ZMod p) ^ I.card = -1 := fun I hI => by
        rw [(Finset.mem_filter.mp hI).2.1]
        exact neg_one_pow_odd (by omega)
      rw [Finset.sum_congr rfl hc, Finset.sum_const, nsmul_eq_mul, mul_neg_one]
      rfl
    have hs3 : (∑ I ∈ F₃, (-1 : ZMod p) ^ I.card) = (zeroSumCount v X (3 * p - 1) : ZMod p) := by
      have hc : ∀ I ∈ F₃, (-1 : ZMod p) ^ I.card = 1 := fun I hI => by
        rw [(Finset.mem_filter.mp hI).2.1]
        exact neg_one_pow_even (by omega)
      rw [Finset.sum_congr rfl hc, Finset.sum_const, nsmul_eq_mul, mul_one]
      rfl
    rw [hs1, hs2, hs3] at hcw
    linear_combination hcw
  -- Final combination with Pascal-Lucas 5-term relation
  have h5 := pascal_lucas_five_terms hp3 v X hX
  have hN0 : zeroSumCount v X 0 = 1 := by
    dsimp only [zeroSumCount]
    have hfilt : X.powerset.filter (fun I => I.card = 0 ∧ ∑ i ∈ I, v i = 0) = {∅} := by
      ext I
      simp only [Finset.mem_filter, Finset.mem_powerset, Finset.mem_singleton, Finset.card_eq_zero]
      constructor
      · rintro ⟨_, rfl, _⟩; rfl
      · rintro rfl; exact ⟨Finset.empty_subset X, rfl, Finset.sum_empty⟩
    rw [hfilt, Finset.card_singleton]
  have hA1 : As v X (2 * p - 3) = -1 := by
    dsimp only [As]
    rw [show 4 * p - 3 - (2 * p - 3) = 2 * p by omega, neg_one_pow_even (by omega),
      one_mul, hN2p]
  have hA2 : As v X (2 * p - 2) = -(zeroSumCount v X (2 * p - 1) : ZMod p) := by
    dsimp only [As]
    rw [show 4 * p - 3 - (2 * p - 2) = 2 * p - 1 by omega, neg_one_pow_odd (by omega),
      neg_one_mul]
  have hA3 : As v X (3 * p - 3) = 0 := by
    dsimp only [As]
    rw [show 4 * p - 3 - (3 * p - 3) = p by omega, hNp0, Nat.cast_zero, mul_zero]
  have hA4 : As v X (3 * p - 2) = (zeroSumCount v X (p - 1) : ZMod p) := by
    dsimp only [As]
    rw [show 4 * p - 3 - (3 * p - 2) = p - 1 by omega, neg_one_pow_even (by omega), one_mul]
  have hA5 : As v X (4 * p - 3) = 1 := by
    dsimp only [As]
    rw [Nat.sub_self, pow_zero, hN0, Nat.cast_one, mul_one]
  rw [hA1, hA2, hA3, hA4, hA5] at h5
  have htwo_zero : (2 : ZMod p) = 0 := by
    linear_combination h5 + hcw_p1 + hNp1_eq_N3p1
  have hdvd2 : p ∣ 2 := (ZMod.natCast_eq_zero_iff 2 p).mp (by simpa using htwo_zero)
  have hle2 : p ≤ 2 := Nat.le_of_dvd (by omega) hdvd2
  omega

private lemma kemnitz_prime_zmod {ι : Type*} [DecidableEq ι] {p : ℕ} (hp : p.Prime)
    (v : ι → ZMod p × ZMod p) (X : Finset ι) (hX : X.card = 4 * p - 3) :
    ∃ I ⊆ X, I.card = p ∧ ∑ i ∈ I, v i = 0 := by
  have : Fact p.Prime := ⟨hp⟩
  by_cases hp2 : p = 2
  · subst hp2
    exact kemnitz_prime_two v X hX
  · have hp3 : 3 ≤ p := by
      have := hp.two_le
      omega
    exact kemnitz_prime_odd hp3 v X hX

private lemma kemnitz_prime_int {ι : Type*} [DecidableEq ι] {p : ℕ} (hp : p.Prime)
    (a : ι → ℤ × ℤ) (X : Finset ι) (hX : X.card = 4 * p - 3) :
    ∃ I ⊆ X, I.card = p ∧ (p : ℤ) ∣ (∑ i ∈ I, (a i).1) ∧ (p : ℤ) ∣ (∑ i ∈ I, (a i).2) := by
  let v : ι → ZMod p × ZMod p := fun i => (((a i).1 : ZMod p), ((a i).2 : ZMod p))
  obtain ⟨I, hIX, hI_card, hI_sum⟩ := kemnitz_prime_zmod hp v X hX
  refine ⟨I, hIX, hI_card, ?_, ?_⟩
  · rw [← ZMod.intCast_zmod_eq_zero_iff_dvd, Int.cast_sum]
    have h1 := congrArg Prod.fst hI_sum
    rw [Prod.fst_sum] at h1
    simpa [v] using h1
  · rw [← ZMod.intCast_zmod_eq_zero_iff_dvd, Int.cast_sum]
    have h2 := congrArg Prod.snd hI_sum
    rw [Prod.snd_sum] at h2
    simpa [v] using h2

private lemma kemnitz_int {ι : Type*} {n : ℕ} {s : Finset ι}
    (a : ι → ℤ × ℤ) (hs : 4 * n - 3 ≤ s.card) :
    ∃ t ⊆ s, t.card = n ∧ (n : ℤ) ∣ (∑ i ∈ t, (a i).1) ∧ (n : ℤ) ∣ (∑ i ∈ t, (a i).2) := by
  classical
  induction n using Nat.prime_composite_induction generalizing ι with
  | zero => exact ⟨∅, by simp⟩
  | one =>
    obtain ⟨t, hts, htc⟩ := Finset.exists_subset_card_eq (n := 1) (by omega)
    exact ⟨t, hts, htc, one_dvd _, one_dvd _⟩
  | prime p hp =>
    obtain ⟨X, hXs, hXc⟩ := Finset.exists_subset_card_eq hs
    obtain ⟨I, hIX, hIc, hd1, hd2⟩ := kemnitz_prime_int hp a X hXc
    exact ⟨I, hIX.trans hXs, hIc, hd1, hd2⟩
  | composite m hm ihm n hn ihn =>
    suffices ∀ k ≤ 4 * m - 3, ∃ 𝒜 : Finset (Finset ι), 𝒜.card = k ∧
        (𝒜 : Set (Finset ι)).Pairwise Disjoint ∧
        ∀ ⦃t⦄, t ∈ 𝒜 → t ⊆ s ∧ t.card = n ∧
          (n : ℤ) ∣ (∑ i ∈ t, (a i).1) ∧ (n : ℤ) ∣ (∑ i ∈ t, (a i).2) by
      obtain ⟨𝒜, h𝒜card, h𝒜disj, h𝒜⟩ := this (4 * m - 3) le_rfl
      obtain ⟨ℬ, hℬ𝒜, hℬcard, hℬ1, hℬ2⟩ :=
        ihm (fun t : Finset ι => ((∑ i ∈ t, (a i).1) / (n : ℤ), (∑ i ∈ t, (a i).2) / (n : ℤ)))
          h𝒜card.ge
      refine ⟨ℬ.biUnion fun x => x,
        Finset.biUnion_subset.mpr fun t ht => (h𝒜 (hℬ𝒜 ht)).1, ?_, ?_, ?_⟩
      · rw [Finset.card_biUnion (h𝒜disj.mono hℬ𝒜),
          Finset.sum_const_nat fun t ht => (h𝒜 (hℬ𝒜 ht)).2.1, hℬcard]
      · rw [Finset.sum_biUnion (h𝒜disj.mono hℬ𝒜), Int.natCast_mul, mul_comm]
        have hdvd_each : ∀ t ∈ ℬ, (n : ℤ) ∣ ∑ i ∈ t, (a i).1 :=
          fun t ht => (h𝒜 (hℬ𝒜 ht)).2.2.1
        rw [← Int.dvd_div_iff_mul_dvd (Finset.dvd_sum hdvd_each),
          Int.sum_div hdvd_each]
        exact hℬ1
      · rw [Finset.sum_biUnion (h𝒜disj.mono hℬ𝒜), Int.natCast_mul, mul_comm]
        have hdvd_each : ∀ t ∈ ℬ, (n : ℤ) ∣ ∑ i ∈ t, (a i).2 :=
          fun t ht => (h𝒜 (hℬ𝒜 ht)).2.2.2
        rw [← Int.dvd_div_iff_mul_dvd (Finset.dvd_sum hdvd_each),
          Int.sum_div hdvd_each]
        exact hℬ2
    intro k hk
    induction k with
    | zero => exact ⟨∅, by simp⟩
    | succ k ih =>
      obtain ⟨𝒜, h𝒜card, h𝒜disj, h𝒜⟩ := ih (Nat.le_of_succ_le hk)
      have hrem : 4 * n - 3 ≤ (s \ 𝒜.biUnion id).card := by
        have hsum_card : (∑ t ∈ 𝒜, t.card) = k * n := by
          rw [Finset.sum_const_nat fun t ht => (h𝒜 ht).2.1, h𝒜card]
        have hbi_le : (𝒜.biUnion id).card ≤ k * n :=
          Finset.card_biUnion_le.trans (le_of_eq hsum_card)
        have hsdiff : s.card - (𝒜.biUnion id).card ≤ (s \ 𝒜.biUnion id).card :=
          Finset.le_card_sdiff _ _
        clear ihm ihn h𝒜 h𝒜disj ih
        have hmn_le : 4 * n + k * n ≤ 4 * (m * n) := by
          calc 4 * n + k * n = (k + 4) * n := by ring
            _ ≤ (4 * m) * n := Nat.mul_le_mul_right n (by omega)
            _ = 4 * (m * n) := by ring
        omega
      obtain ⟨t₀, ht₀, ht₀card, hd1, hd2⟩ := ihn a hrem
      have ht₀_notMem : t₀ ∉ 𝒜 := by
        intro hmem
        have hdisj0 : Disjoint t₀ t₀ :=
          sdiff_disjoint.mono ht₀ (Finset.subset_biUnion_of_mem id hmem)
        have h0 : t₀ = ∅ := disjoint_self.mp hdisj0
        rw [h0, Finset.card_empty] at ht₀card
        omega
      refine ⟨𝒜.cons t₀ ht₀_notMem, by rw [Finset.card_cons, h𝒜card], ?_, ?_⟩
      · simp only [Finset.cons_eq_insert, Finset.coe_insert, Set.pairwise_insert_of_symm,
          Finset.mem_coe]
        exact ⟨h𝒜disj, fun t ht _ =>
          sdiff_disjoint.mono ht₀ (Finset.subset_biUnion_of_mem id ht)⟩
      · simp only [Finset.cons_eq_insert, Finset.mem_insert, forall_eq_or_imp]
        exact ⟨⟨ht₀.trans Finset.sdiff_subset, ht₀card, hd1, hd2⟩, h𝒜⟩

end Problem8Aux

theorem problem8 (n : ℕ) (hn : 1 ≤ n)
    (f : Fin (4 * n - 3) → ZMod n × ZMod n) :
    ∃ s : Finset (Fin (4 * n - 3)),
      s.card = n ∧ ∑ i ∈ s, f i = 0 := by
  have : NeZero n := ⟨by omega⟩
  let a : Fin (4 * n - 3) → ℤ × ℤ := fun i => (((f i).1.val : ℤ), ((f i).2.val : ℤ))
  have hcard : 4 * n - 3 ≤ (Finset.univ : Finset (Fin (4 * n - 3))).card := by
    simp
  obtain ⟨s, _, hscard, hd1, hd2⟩ := kemnitz_int a hcard
  refine ⟨s, hscard, Prod.ext ?_ ?_⟩
  · rw [Prod.fst_sum, Prod.fst_zero]
    rw [← ZMod.intCast_zmod_eq_zero_iff_dvd, Int.cast_sum] at hd1
    simpa [a, ZMod.natCast_zmod_val] using hd1
  · rw [Prod.snd_sum, Prod.snd_zero]
    rw [← ZMod.intCast_zmod_eq_zero_iff_dvd, Int.cast_sum] at hd2
    simpa [a, ZMod.natCast_zmod_val] using hd2
