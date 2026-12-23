import Mathlib.FieldTheory.ChevalleyWarning
import Mathlib.Data.Nat.Choose.Lucas
import Mathlib.Data.ZMod.Basic
import Mathlib.Algebra.BigOperators.Group.Finset.Sigma
import Mathlib.Algebra.BigOperators.Ring.Finset
import Mathlib.Data.Finset.Powerset
import Mathlib.Data.Fintype.Option

open Finset

/-- Number of zero-sum subsets of `J` of size `k`. -/
def zc {ι M : Type*} [AddCommMonoid M] [DecidableEq M] (v : ι → M) (k : ℕ) (J : Finset ι) : ℕ :=
  ((J.powersetCard k).filter (fun A => ∑ i ∈ A, v i = 0)).card

section Prime

variable {p : ℕ} [Fact p.Prime]

lemma cw_sum {σ : Type*} [Fintype σ] [DecidableEq σ] (v : σ → ZMod p × ZMod p)
    (h : 3 * p - 3 < Fintype.card σ) :
    ∑ A ∈ (univ : Finset (Finset σ)).filter (fun A => p ∣ A.card ∧ ∑ i ∈ A, v i = 0),
      (-1 : ZMod p) ^ A.card = 0 := by
  have hp : p.Prime := Fact.out
  have hp2 := hp.two_le
  set c : Fin 3 → σ → ZMod p := ![fun _ => 1, fun j => (v j).1, fun j => (v j).2] with hc
  set f : Fin 3 → MvPolynomial σ (ZMod p) :=
    fun i => ∑ j, MvPolynomial.C (c i j) * MvPolynomial.X j ^ (p - 1) with hf
  have hdeg : ∀ i, (f i).totalDegree ≤ p - 1 := by
    intro i
    refine MvPolynomial.totalDegree_finsetSum_le fun j _ => ?_
    refine le_trans (MvPolynomial.totalDegree_mul _ _) ?_
    rw [MvPolynomial.totalDegree_C, zero_add, MvPolynomial.totalDegree_X_pow]
  have hsum : ∑ i, (f i).totalDegree < Fintype.card σ := by
    refine lt_of_le_of_lt (sum_le_sum fun i _ => hdeg i) ?_
    rw [sum_const, card_univ, Fintype.card_fin, smul_eq_mul]
    omega
  have hcw := char_dvd_card_solutions_of_fintype_sum_lt p hsum
  set supp : (σ → ZMod p) → Finset σ := fun x => univ.filter (fun j => x j ≠ 0) with hsupp
  set good : Finset σ → Prop := fun A => p ∣ A.card ∧ ∑ i ∈ A, v i = 0 with hgood
  have heval : ∀ (x : σ → ZMod p) i, MvPolynomial.eval x (f i) = ∑ j ∈ supp x, c i j := by
    intro x i
    rw [hf, map_sum, hsupp, sum_filter]
    refine sum_congr rfl fun j _ => ?_
    rw [map_mul, map_pow, MvPolynomial.eval_C, MvPolynomial.eval_X]
    split_ifs with h
    · rw [ZMod.pow_card_sub_one_eq_one h, mul_one]
    · rw [not_not] at h
      rw [h, zero_pow (by omega), mul_zero]
  have hiff : ∀ x : σ → ZMod p, (∀ i, MvPolynomial.eval x (f i) = 0) ↔ good (supp x) := by
    intro x
    simp only [heval]
    rw [Fin.forall_fin_succ, Fin.forall_fin_succ, Fin.forall_fin_one]
    have e0 : ∑ j ∈ supp x, c 0 j = ((supp x).card : ZMod p) := by
      rw [card_eq_sum_ones, Nat.cast_sum, Nat.cast_one]
      rfl
    have e1 : ∑ j ∈ supp x, c (Fin.succ 0) j = (∑ j ∈ supp x, v j).1 := by
      rw [Prod.fst_sum]
      rfl
    have e2 : ∑ j ∈ supp x, c (Fin.succ (Fin.succ 0)) j = (∑ j ∈ supp x, v j).2 := by
      rw [Prod.snd_sum]
      rfl
    show _ ↔ p ∣ (supp x).card ∧ ∑ i ∈ supp x, v i = 0
    rw [e0, e1, e2, ZMod.natCast_eq_zero_iff, Prod.ext_iff]
    rfl
  have hfiber : ∀ A : Finset σ,
      (univ.filter (fun x : σ → ZMod p => supp x = A)).card = (p - 1) ^ A.card := by
    intro A
    have e : univ.filter (fun x : σ → ZMod p => supp x = A)
        = Fintype.piFinset (fun j => if j ∈ A then univ.erase (0 : ZMod p) else {0}) := by
      ext x
      simp only [mem_filter, mem_univ, true_and, Fintype.mem_piFinset]
      constructor
      · intro h j
        subst h
        by_cases hj : x j = 0
        · simp [hsupp, hj]
        · simp [hsupp, hj]
      · intro h
        ext j
        have := h j
        by_cases hj : j ∈ A
        · rw [ite_cond_eq_true _ _ (eq_true hj)] at this
          simp [hsupp, hj, (mem_erase.mp this).1]
        · rw [ite_cond_eq_false _ _ (eq_false hj), mem_singleton] at this
          simp [hsupp, hj, this]
    rw [e, Fintype.card_piFinset]
    have : ∀ j, (if j ∈ A then univ.erase (0 : ZMod p) else {0}).card
        = if j ∈ A then p - 1 else 1 := by
      intro j
      split_ifs
      · rw [card_erase_of_mem (mem_univ _), card_univ, ZMod.card]
      · rw [card_singleton]
    simp only [this]
    rw [prod_ite_mem, univ_inter, prod_const]
  have hcount : Fintype.card { x : σ → ZMod p // ∀ i, MvPolynomial.eval x (f i) = 0 }
      = ∑ A ∈ (univ : Finset (Finset σ)).filter good, (p - 1) ^ A.card := by
    rw [Fintype.card_subtype]
    rw [card_eq_sum_card_fiberwise (f := supp) (t := (univ : Finset (Finset σ)).filter good)]
    · refine sum_congr rfl fun A hA => ?_
      rw [mem_filter] at hA
      rw [← hfiber A, filter_filter]
      congr 1
      refine filter_congr fun x _ => ?_
      constructor
      · exact fun h => h.2
      · intro h
        exact ⟨(hiff x).mpr (h ▸ hA.2), h⟩
    · intro x hx
      rw [mem_coe, mem_filter] at hx
      rw [mem_coe, mem_filter]
      exact ⟨mem_univ _, (hiff x).mp hx.2⟩
  have hcw' : p ∣ ∑ A ∈ (univ : Finset (Finset σ)).filter good, (p - 1) ^ A.card := by
    rw [← hcount]
    convert hcw
  rw [← ZMod.natCast_eq_zero_iff, Nat.cast_sum] at hcw'
  rw [← hcw']
  refine sum_congr rfl fun A _ => ?_
  rw [Nat.cast_pow, Nat.cast_sub (by omega), ZMod.natCast_self, Nat.cast_one, zero_sub]

variable {ι : Type} [DecidableEq ι]

lemma zc_subtype (v : ι → ZMod p × ZMod p) (k : ℕ) (J : Finset ι) :
    zc (fun j : J => v j) k univ = zc v k J := by
  have hJ : (univ : Finset J).map (Function.Embedding.subtype _) = J := by
    rw [univ_eq_attach, attach_map_val]
  unfold zc
  conv_rhs => rw [← hJ, powersetCard_map, filter_map, card_map]
  congr 1
  refine filter_congr fun A _ => ?_
  show _ ↔ ∑ i ∈ A.map (Function.Embedding.subtype _), v i = 0
  rw [sum_map]
  rfl

lemma zc_zero (v : ι → ZMod p × ZMod p) (J : Finset ι) : zc v 0 J = 1 := by
  simp [zc, powersetCard_zero, filter_singleton]

lemma zc_of_card_lt (v : ι → ZMod p × ZMod p) (k : ℕ) (J : Finset ι) (h : J.card < k) :
    zc v k J = 0 := by
  simp [zc, powersetCard_eq_empty.mpr h]

lemma key (hp2 : p ≠ 2) (v : ι → ZMod p × ZMod p) (J : Finset ι)
    (h1 : 3 * p - 2 ≤ J.card) (h2 : J.card ≤ 4 * p - 2) :
    (1 : ZMod p) - zc v p J + zc v (2 * p) J - zc v (3 * p) J = 0 := by
  have hp : p.Prime := Fact.out
  have hp2' := hp.two_le
  have hodd : Odd p := hp.odd_of_ne_two hp2
  set w : J → ZMod p × ZMod p := fun j => v j with hw
  have h := cw_sum (p := p) w (by rw [Fintype.card_coe]; omega)
  have hmaps : ∀ A ∈ (univ : Finset (Finset J)).filter
      (fun A => p ∣ A.card ∧ ∑ i ∈ A, w i = 0), A.card ∈ (range 4).image (fun m => m * p) := by
    intro A hA
    rw [mem_filter] at hA
    obtain ⟨m, hm⟩ := hA.2.1
    have hle : A.card ≤ 4 * p - 2 := by
      refine le_trans (le_trans (card_le_univ A) ?_) h2
      rw [Fintype.card_coe]
    rw [mem_image]
    refine ⟨m, mem_range.mpr ?_, by rw [hm, mul_comm]⟩
    by_contra hm4
    have : p * 4 ≤ p * m := Nat.mul_le_mul_left _ (by omega)
    omega
  rw [← sum_fiberwise_of_maps_to hmaps] at h
  have hinner : ∀ k ∈ (range 4).image (fun m => m * p),
      ∑ A ∈ ((univ : Finset (Finset J)).filter
          (fun A => p ∣ A.card ∧ ∑ i ∈ A, w i = 0)).filter (fun A => A.card = k),
        (-1 : ZMod p) ^ A.card = (-1) ^ k * (zc v k J : ZMod p) := by
    intro k hk
    rw [mem_image] at hk
    obtain ⟨m, _, rfl⟩ := hk
    have e : ((univ : Finset (Finset J)).filter
          (fun A => p ∣ A.card ∧ ∑ i ∈ A, w i = 0)).filter (fun A => A.card = m * p)
        = ((univ : Finset J).powersetCard (m * p)).filter (fun A => ∑ i ∈ A, w i = 0) := by
      ext A
      simp only [mem_filter, mem_univ, true_and, mem_powersetCard, subset_univ]
      constructor
      · rintro ⟨⟨_, h⟩, hc⟩
        exact ⟨hc, h⟩
      · rintro ⟨hc, h⟩
        exact ⟨⟨hc ▸ dvd_mul_left _ _, h⟩, hc⟩
    rw [e, ← zc_subtype v (m * p) J, zc]
    rw [sum_congr rfl (g := fun _ => (-1 : ZMod p) ^ (m * p)), sum_const, nsmul_eq_mul, mul_comm]
    intro A hA
    rw [mem_filter, mem_powersetCard] at hA
    rw [hA.1.2]
  rw [sum_congr rfl hinner, sum_image] at h
  · simp only [sum_range_succ, sum_range_zero, zero_add, zero_mul, one_mul, pow_zero,
      zc_zero, Nat.cast_one] at h
    have e1 : (-1 : ZMod p) ^ p = -1 := hodd.neg_one_pow
    have e2 : (-1 : ZMod p) ^ (2 * p) = 1 := by rw [pow_mul, neg_one_sq, one_pow]
    have e3 : (-1 : ZMod p) ^ (3 * p) = -1 := by
      rw [show 3 * p = 2 * p + p by ring, pow_add, e2, e1, one_mul]
    rw [e1, e2, e3] at h
    linear_combination h
  · intro a _ b _ hab
    exact Nat.eq_of_mul_eq_mul_right hp.pos hab

lemma corB (hp2 : p ≠ 2) (v : ι → ZMod p × ZMod p) (J : Finset ι)
    (h1 : 3 * p - 2 ≤ J.card) (h2 : J.card ≤ 3 * p - 1) :
    (1 : ZMod p) - zc v p J + zc v (2 * p) J = 0 := by
  have hp : p.Prime := Fact.out
  have hp2' := hp.two_le
  have h := key hp2 v J h1 (by omega)
  rw [zc_of_card_lt v (3 * p) J (by omega), Nat.cast_zero, sub_zero] at h
  exact h

lemma zc_insertNone (v : ι → ZMod p × ZMod p) (k : ℕ) (J : Finset ι) :
    zc (fun o : Option ι => o.elim 0 v) (k + 1) (insertNone J) = zc v (k + 1) J + zc v k J := by
  set w : Option ι → ZMod p × ZMod p := fun o => o.elim 0 v with hw
  set J' := J.map Function.Embedding.some with hJ'
  have hnone : none ∉ J' := by simp [hJ']
  have hins : insertNone J = insert none J' := by
    ext o
    cases o <;> simp [hJ']
  have hsome : ∀ n, zc w n J' = zc v n J := by
    intro n
    unfold zc
    rw [hJ', powersetCard_map, filter_map, card_map]
    congr 1
    refine filter_congr fun A _ => ?_
    show ∑ i ∈ A.map Function.Embedding.some, w i = 0 ↔ _
    rw [sum_map]
    rfl
  have hmemnone : ∀ B ∈ J'.powersetCard k, none ∉ B := fun B hB h =>
    hnone ((mem_powersetCard.mp hB).1 h)
  rw [← hsome, ← hsome]
  unfold zc
  rw [hins, powersetCard_succ_insert hnone, filter_union, card_union_of_disjoint]
  · congr 1
    rw [filter_image, card_image_of_injOn]
    · congr 1
      refine filter_congr fun B hB => ?_
      rw [sum_insert (hmemnone B hB)]
      simp [hw]
    · intro A hA B hB hAB
      rw [coe_filter] at hA hB
      have h' := congrArg (fun s => s.erase none) hAB
      simpa only [erase_insert (hmemnone A hA.1), erase_insert (hmemnone B hB.1)] using h'
  · rw [disjoint_left]
    intro A hA hA'
    rw [mem_filter, mem_powersetCard] at hA
    rw [mem_filter, mem_image] at hA'
    obtain ⟨⟨B, _, rfl⟩, _⟩ := hA'
    exact hnone (hA.1.1 (mem_insert_self _ _))

lemma corA (hp2 : p ≠ 2) (v : ι → ZMod p × ZMod p) (J : Finset ι) (h : J.card = 3 * p - 3) :
    (1 : ZMod p) - (zc v p J + zc v (p - 1) J) + (zc v (2 * p) J + zc v (2 * p - 1) J) = 0 := by
  have hp : p.Prime := Fact.out
  have hp2' := hp.two_le
  have hc : (insertNone J).card = 3 * p - 2 := by
    rw [card_insertNone]
    omega
  have h1 := corB hp2 (fun o : Option ι => o.elim 0 v) (insertNone J) (by omega) (by omega)
  have e1 := zc_insertNone v (p - 1) J
  have e2 := zc_insertNone v (2 * p - 1) J
  rw [show p - 1 + 1 = p by omega] at e1
  rw [show 2 * p - 1 + 1 = 2 * p by omega] at e2
  rw [e1, e2] at h1
  push_cast at h1
  exact h1

lemma sum_zc (v : ι → ZMod p × ZMod p) (X : Finset ι) (m k : ℕ) (hk : k ≤ m) :
    ∑ I ∈ X.powersetCard m, zc v k I = zc v k X * (X.card - k).choose (m - k) := by
  set Z := (X.powersetCard k).filter (fun A => ∑ i ∈ A, v i = 0) with hZ
  have h1 : ∀ I ∈ X.powersetCard m, zc v k I = (Z.filter (fun A => A ⊆ I)).card := by
    intro I hI
    rw [mem_powersetCard] at hI
    unfold zc
    congr 1
    ext A
    simp only [hZ, mem_filter, mem_powersetCard]
    constructor
    · rintro ⟨⟨h1, h2⟩, h3⟩
      exact ⟨⟨⟨h1.trans hI.1, h2⟩, h3⟩, h1⟩
    · rintro ⟨⟨⟨_, h2⟩, h3⟩, h1⟩
      exact ⟨⟨h1, h2⟩, h3⟩
  rw [sum_congr rfl h1]
  have h2 : ∑ I ∈ X.powersetCard m, (Z.filter (fun A => A ⊆ I)).card
      = ∑ A ∈ Z, ((X.powersetCard m).filter (fun I => A ⊆ I)).card := by
    simp only [card_filter]
    rw [sum_comm]
  rw [h2]
  have h3 : ∀ A ∈ Z, ((X.powersetCard m).filter (fun I => A ⊆ I)).card
      = (X.card - k).choose (m - k) := by
    intro A hA
    rw [hZ, mem_filter, mem_powersetCard] at hA
    rw [card_filter_powersetCard_subset A X m hA.1.1 (by omega), hA.1.2]
  rw [sum_congr rfl h3, sum_const, smul_eq_mul]
  rfl

lemma lucas_zmod (a b c d : ℕ) (hb : b < p) (hd : d < p) :
    (((p * a + b).choose (p * c + d) : ℕ) : ZMod p) = (b.choose d : ZMod p) * a.choose c := by
  have hp : p.Prime := Fact.out
  have h := Choose.choose_modEq_choose_mod_mul_choose_div_nat (n := p * a + b)
    (k := p * c + d) (p := p)
  rw [Nat.mul_add_mod, Nat.mul_add_mod, Nat.mod_eq_of_lt hb, Nat.mod_eq_of_lt hd,
    Nat.mul_add_div hp.pos, Nat.mul_add_div hp.pos, Nat.div_eq_of_lt hb, Nat.div_eq_of_lt hd,
    add_zero, add_zero] at h
  rw [← Nat.cast_mul, ZMod.natCast_eq_natCast_iff]
  exact h

lemma reiher (hp2 : p ≠ 2) (v : ι → ZMod p × ZMod p) (X : Finset ι) (hX : X.card = 4 * p - 3) :
    zc v p X ≠ 0 := by
  intro h0
  have hp : p.Prime := Fact.out
  have hp2' := hp.two_le
  have hp3 : 3 ≤ p := by omega
  have hsub : ∀ J ⊆ X, zc v p J = 0 := by
    intro J hJ
    have : zc v p J ≤ zc v p X :=
      card_le_card (filter_subset_filter _ (powersetCard_mono hJ))
    omega
  have hcorB : ∀ J ⊆ X, 3 * p - 2 ≤ J.card → J.card ≤ 3 * p - 1 →
      (zc v (2 * p) J : ZMod p) = -1 := by
    intro J hJ h1 h2
    have h := corB hp2 v J h1 h2
    rw [hsub J hJ, Nat.cast_zero, sub_zero] at h
    linear_combination h
  have h3p : zc v (3 * p) X = 0 := by
    rw [zc, card_eq_zero, filter_eq_empty_iff]
    intro A hA hA0
    rw [mem_powersetCard] at hA
    obtain ⟨x, hx⟩ : A.Nonempty := card_pos.mp (by omega)
    have hce : (A.erase x).card = 3 * p - 1 := by
      rw [card_erase_of_mem hx]
      omega
    have h1 := hcorB (A.erase x) ((erase_subset _ _).trans hA.1) (by omega) (by omega)
    have h2 : zc v (2 * p) (A.erase x) ≠ 0 := by
      intro h
      rw [h, Nat.cast_zero] at h1
      exact one_ne_zero (neg_eq_zero.mp h1.symm)
    obtain ⟨B, hB⟩ := card_ne_zero.mp h2
    rw [mem_filter, mem_powersetCard] at hB
    have hBA : B ⊆ A := hB.1.1.trans (erase_subset _ _)
    have h3 : A \ B ∈ (X.powersetCard p).filter (fun A => ∑ i ∈ A, v i = 0) := by
      rw [mem_filter, mem_powersetCard]
      refine ⟨⟨sdiff_subset.trans hA.1, ?_⟩, ?_⟩
      · rw [card_sdiff_of_subset hBA]
        omega
      · have := sum_sdiff (f := v) hBA
        rw [hB.2, add_zero, hA0] at this
        exact this
    exact card_ne_zero_of_mem h3 h0
  have ha := key hp2 v X (by omega) (by omega)
  rw [h0, h3p, Nat.cast_zero, sub_zero, sub_zero] at ha
  have hb : -(zc v (p - 1) X : ZMod p) + zc v (2 * p - 1) X - zc v (3 * p - 1) X = 0 := by
    have hc : (insertNone X).card = 4 * p - 2 := by
      rw [card_insertNone]
      omega
    have h := key hp2 (fun o : Option ι => o.elim 0 v) (insertNone X) (by omega) (by omega)
    have e1 := zc_insertNone v (p - 1) X
    have e2 := zc_insertNone v (2 * p - 1) X
    have e3 := zc_insertNone v (3 * p - 1) X
    rw [show p - 1 + 1 = p by omega] at e1
    rw [show 2 * p - 1 + 1 = 2 * p by omega] at e2
    rw [show 3 * p - 1 + 1 = 3 * p by omega] at e3
    rw [e1, e2, e3, h0, h3p] at h
    push_cast at h
    linear_combination h - ha
  -- averaging over subsets of size `3p - 3`
  have hsumc : ∀ k, k ≤ 3 * p - 3 →
      ∑ I ∈ X.powersetCard (3 * p - 3), (zc v k I : ZMod p)
        = (zc v k X : ZMod p) * ((4 * p - 3 - k).choose (3 * p - 3 - k) : ℕ) := by
    intro k hk
    rw [← Nat.cast_sum, sum_zc v X _ k hk, hX, Nat.cast_mul]
  have hc0 : ((4 * p - 3).choose (3 * p - 3) : ZMod p) = 3 := by
    rw [show 4 * p - 3 = p * 3 + (p - 3) by omega, show 3 * p - 3 = p * 2 + (p - 3) by omega,
      lucas_zmod _ _ _ _ (by omega) (by omega), Nat.choose_self,
      show Nat.choose 3 2 = 3 by decide]
    simp
  have hc1 : ((4 * p - 3 - (p - 1)).choose (3 * p - 3 - (p - 1)) : ZMod p) = 2 := by
    rw [show 4 * p - 3 - (p - 1) = p * 2 + (p - 2) by omega,
      show 3 * p - 3 - (p - 1) = p * 1 + (p - 2) by omega,
      lucas_zmod _ _ _ _ (by omega) (by omega), Nat.choose_self,
      show Nat.choose 2 1 = 2 by decide]
    simp
  have hc2 : ((4 * p - 3 - (2 * p - 1)).choose (3 * p - 3 - (2 * p - 1)) : ZMod p) = 1 := by
    rw [show 4 * p - 3 - (2 * p - 1) = p * 1 + (p - 2) by omega,
      show 3 * p - 3 - (2 * p - 1) = p * 0 + (p - 2) by omega,
      lucas_zmod _ _ _ _ (by omega) (by omega), Nat.choose_self, Nat.choose_zero_right]
    simp
  have hc3 : ((4 * p - 3 - 2 * p).choose (3 * p - 3 - 2 * p) : ZMod p) = 1 := by
    rw [show 4 * p - 3 - 2 * p = p * 1 + (p - 3) by omega,
      show 3 * p - 3 - 2 * p = p * 0 + (p - 3) by omega,
      lucas_zmod _ _ _ _ (by omega) (by omega), Nat.choose_self, Nat.choose_zero_right]
    simp
  have havg : (3 : ZMod p) - zc v (p - 1) X * 2 + (zc v (2 * p) X * 1 + zc v (2 * p - 1) X * 1)
      = 0 := by
    have h1 : ∑ I ∈ X.powersetCard (3 * p - 3),
        ((1 : ZMod p) - zc v (p - 1) I + (zc v (2 * p) I + zc v (2 * p - 1) I)) = 0 := by
      refine sum_eq_zero fun I hI => ?_
      rw [mem_powersetCard] at hI
      have h := corA hp2 v I hI.2
      rw [hsub I hI.1, Nat.cast_zero, zero_add] at h
      exact h
    rw [sum_add_distrib, sum_sub_distrib, sum_add_distrib, sum_const, card_powersetCard, hX,
      nsmul_eq_mul, mul_one, hc0, hsumc (p - 1) (by omega), hsumc (2 * p - 1) (by omega), hc1,
      hc2] at h1
    rcases eq_or_lt_of_le hp3 with h3 | h3
    · have h2p : 2 * p ≤ 3 * p - 3 := by omega
      rw [hsumc (2 * p) h2p, hc3] at h1
      exact h1
    · have h2p : 2 * p ≤ 3 * p - 3 := by omega
      rw [hsumc (2 * p) h2p, hc3] at h1
      exact h1
  -- double counting
  have hchi : (zc v (p - 1) X : ZMod p) = zc v (3 * p - 1) X := by
    set S1 := (X.powersetCard (p - 1)).filter (fun A => ∑ i ∈ A, v i = 0) with hS1
    set S3 := (X.powersetCard (3 * p - 1)).filter (fun A => ∑ i ∈ A, v i = 0) with hS3
    have hcount : ∑ A ∈ S1, zc v (2 * p) (X \ A) = ∑ D ∈ S3, zc v (2 * p) D := by
      unfold zc
      rw [← card_sigma, ← card_sigma]
      refine card_nbij' (fun q => ⟨q.1 ∪ q.2, q.2⟩) (fun q => ⟨q.1 \ q.2, q.2⟩) ?_ ?_ ?_ ?_
      · rintro ⟨A, C⟩ h
        simp only [mem_coe, mem_sigma, hS1, hS3, mem_filter, mem_powersetCard] at h ⊢
        obtain ⟨⟨⟨hAX, hAc⟩, hA0⟩, ⟨hCX, hCc⟩, hC0⟩ := h
        have hdis : Disjoint A C := disjoint_of_subset_right hCX disjoint_sdiff
        refine ⟨⟨⟨union_subset hAX (hCX.trans sdiff_subset), ?_⟩, ?_⟩,
          ⟨subset_union_right, hCc⟩, hC0⟩
        · rw [card_union_of_disjoint hdis]
          omega
        · rw [sum_union hdis, hA0, hC0, add_zero]
      · rintro ⟨D, C⟩ h
        simp only [mem_coe, mem_sigma, hS1, hS3, mem_filter, mem_powersetCard] at h ⊢
        obtain ⟨⟨⟨hDX, hDc⟩, hD0⟩, ⟨hCD, hCc⟩, hC0⟩ := h
        refine ⟨⟨⟨sdiff_subset.trans hDX, ?_⟩, ?_⟩, ⟨?_, hCc⟩, hC0⟩
        · rw [card_sdiff_of_subset hCD]
          omega
        · have := sum_sdiff (f := v) hCD
          rwa [hC0, add_zero, hD0] at this
        · intro x hx
          rw [mem_sdiff, mem_sdiff]
          exact ⟨hDX (hCD hx), fun h => h.2 hx⟩
      · rintro ⟨A, C⟩ h
        simp only [mem_coe, mem_sigma, mem_powersetCard, mem_filter] at h
        have hdis : Disjoint A C := disjoint_of_subset_right h.2.1.1 disjoint_sdiff
        simp only [union_sdiff_cancel_right hdis]
      · rintro ⟨D, C⟩ h
        simp only [mem_coe, mem_sigma, mem_powersetCard, mem_filter] at h
        simp only [sdiff_union_of_subset h.2.1.1]
    have hL : ∑ A ∈ S1, (zc v (2 * p) (X \ A) : ZMod p) = -(S1.card : ZMod p) := by
      rw [card_eq_sum_ones, Nat.cast_sum, ← sum_neg_distrib]
      refine sum_congr rfl fun A hA => ?_
      rw [hS1, mem_filter, mem_powersetCard] at hA
      have hc : (X \ A).card = 3 * p - 2 := by
        rw [card_sdiff_of_subset hA.1.1]
        omega
      rw [Nat.cast_one]
      exact hcorB _ sdiff_subset (by omega) (by omega)
    have hR : ∑ D ∈ S3, (zc v (2 * p) D : ZMod p) = -(S3.card : ZMod p) := by
      rw [card_eq_sum_ones, Nat.cast_sum, ← sum_neg_distrib]
      refine sum_congr rfl fun D hD => ?_
      rw [hS3, mem_filter, mem_powersetCard] at hD
      rw [Nat.cast_one]
      exact hcorB _ hD.1.1 (by omega) (by omega)
    have h := congrArg (fun n : ℕ => (n : ZMod p)) hcount
    simp only [Nat.cast_sum] at h
    rw [hL, hR, neg_inj] at h
    exact h
  have h2 : (2 : ZMod p) = 0 := by linear_combination havg - ha - hb + hchi
  have h3 : ((2 : ℕ) : ZMod p) = 0 := by exact_mod_cast h2
  rw [ZMod.natCast_eq_zero_iff] at h3
  have := Nat.le_of_dvd (by norm_num) h3
  omega

end Prime

/-- The Erdős–Ginzburg–Ziv property in `ℤ²`, for arbitrary finite families. -/
def Good (n : ℕ) : Prop :=
  ∀ (ι : Type) [DecidableEq ι] (s : Finset ι) (v : ι → ℤ × ℤ), 4 * n - 3 ≤ s.card →
    ∃ t ⊆ s, t.card = n ∧ (n : ℤ) ∣ (∑ i ∈ t, v i).1 ∧ (n : ℤ) ∣ (∑ i ∈ t, v i).2

lemma good_one : Good 1 := by
  intro ι _ s v hs
  obtain ⟨x, hx⟩ : s.Nonempty := card_pos.mp (by omega)
  exact ⟨{x}, by simpa using hx, card_singleton _, by simp, by simp⟩

lemma good_prime (p : ℕ) (hp : p.Prime) : Good p := by
  intro ι _ s v hs
  haveI : Fact p.Prime := ⟨hp⟩
  set w : ι → ZMod p × ZMod p := fun i => (((v i).1 : ZMod p), ((v i).2 : ZMod p)) with hw
  have hred : ∀ t : Finset ι, ∑ i ∈ t, w i = 0 →
      (p : ℤ) ∣ (∑ i ∈ t, v i).1 ∧ (p : ℤ) ∣ (∑ i ∈ t, v i).2 := by
    intro t ht
    have h1 : (∑ i ∈ t, w i).1 = 0 := by rw [ht]; rfl
    have h2 : (∑ i ∈ t, w i).2 = 0 := by rw [ht]; rfl
    rw [Prod.fst_sum] at h1
    rw [Prod.snd_sum] at h2
    rw [Prod.fst_sum, Prod.snd_sum, ← ZMod.intCast_zmod_eq_zero_iff_dvd,
      ← ZMod.intCast_zmod_eq_zero_iff_dvd]
    push_cast
    exact ⟨h1, h2⟩
  by_cases hp2 : p = 2
  · subst hp2
    have h4 : (univ : Finset (ZMod 2 × ZMod 2)).card < s.card := by
      rw [card_univ, Fintype.card_prod, ZMod.card]
      omega
    obtain ⟨a, ha, b, hb, hab, heq⟩ :=
      exists_ne_map_eq_of_card_lt_of_maps_to h4 (f := w) (fun _ _ => mem_univ _)
    refine ⟨{a, b}, ?_, card_pair hab, hred _ ?_⟩
    · intro x hx
      rcases mem_insert.mp hx with h | h
      · exact h ▸ ha
      · exact (mem_singleton.mp h) ▸ hb
    · rw [sum_pair hab, heq]
      exact Prod.ext (CharTwo.add_self_eq_zero _) (CharTwo.add_self_eq_zero _)
  · obtain ⟨X, hX, hXc⟩ := exists_subset_card_eq hs
    have h := reiher hp2 w X hXc
    obtain ⟨t, ht⟩ := card_ne_zero.mp h
    rw [mem_filter, mem_powersetCard] at ht
    exact ⟨t, ht.1.1.trans hX, ht.1.2, hred t ht.2⟩

lemma good_mul (a b : ℕ) (ha : 1 ≤ a) (hb : 1 ≤ b) (Ha : Good a) (Hb : Good b) :
    Good (a * b) := by
  intro ι _ s v hs
  have extract : ∀ k ≤ 4 * b - 3, ∃ F : Finset (Finset ι), F.card = k ∧
      (∀ B ∈ F, B ⊆ s ∧ B.card = a ∧ (a : ℤ) ∣ (∑ i ∈ B, v i).1 ∧
        (a : ℤ) ∣ (∑ i ∈ B, v i).2) ∧ (F : Set (Finset ι)).PairwiseDisjoint id := by
    intro k
    induction k with
    | zero =>
      intro _
      exact ⟨∅, card_empty, by simp, by simp⟩
    | succ k ih =>
      intro hk
      obtain ⟨F, hFc, hF, hFd⟩ := ih (by omega)
      set U := F.biUnion id with hU
      have hUc : U.card ≤ k * a := by
        rw [← hFc]
        refine card_biUnion_le_card_mul _ _ _ fun B hB => ?_
        exact (hF B hB).2.1.le
      have hrest : 4 * a - 3 ≤ (s \ U).card := by
        have h1 := le_card_sdiff U s
        have h2 : k * a ≤ (4 * b - 4) * a := Nat.mul_le_mul_right _ (by omega)
        have h3 : (4 * b - 4) * a + 4 * a = 4 * (a * b) := by
          rw [← Nat.add_mul, show 4 * b - 4 + 4 = 4 * b by omega]
          ring
        obtain ⟨m, hm⟩ : ∃ m, a * b = m := ⟨_, rfl⟩
        rw [hm] at hs h3
        generalize (4 * b - 4) * a = q at h2 h3
        generalize k * a = r at h2 hUc
        omega
      obtain ⟨B, hB, hBc, hB1, hB2⟩ := Ha ι (s \ U) v hrest
      have hBU : Disjoint B U := disjoint_of_subset_left hB sdiff_disjoint
      have hBF : B ∉ F := by
        intro h
        have h1 : B ⊆ U := subset_biUnion_of_mem id h
        have h2 : B = ∅ := disjoint_self.mp (disjoint_of_subset_right h1 hBU)
        rw [h2, card_empty] at hBc
        omega
      refine ⟨insert B F, by rw [card_insert_of_notMem hBF, hFc], ?_, ?_⟩
      · intro C hC
        rcases mem_insert.mp hC with rfl | hC
        · exact ⟨hB.trans sdiff_subset, hBc, hB1, hB2⟩
        · exact hF C hC
      · rw [coe_insert]
        refine hFd.insert fun C hC _ => ?_
        exact disjoint_of_subset_right (subset_biUnion_of_mem id hC) hBU
  obtain ⟨F, hFc, hF, hFd⟩ := extract (4 * b - 3) le_rfl
  obtain ⟨T, hT, hTc, hT1, hT2⟩ := Hb (Finset ι) F
    (fun B => ((∑ i ∈ B, v i).1 / a, (∑ i ∈ B, v i).2 / a)) hFc.ge
  have hTd : (T : Set (Finset ι)).PairwiseDisjoint id := hFd.subset (coe_subset.mpr hT)
  refine ⟨T.biUnion id, ?_, ?_, ?_, ?_⟩
  · exact biUnion_subset.mpr fun B hB => (hF B (hT hB)).1
  · rw [card_biUnion hTd, mul_comm, ← hTc, ← smul_eq_mul, ← sum_const]
    exact sum_congr rfl fun B hB => (hF B (hT hB)).2.1
  · have e : (∑ i ∈ T.biUnion id, v i).1 = (a : ℤ) * ∑ B ∈ T, (∑ i ∈ B, v i).1 / a := by
      rw [sum_biUnion hTd, Prod.fst_sum, mul_sum]
      exact sum_congr rfl fun B hB => (Int.mul_ediv_cancel' (hF B (hT hB)).2.2.1).symm
    rw [Prod.fst_sum] at hT1
    rw [e, Nat.cast_mul]
    exact mul_dvd_mul_left _ hT1
  · have e : (∑ i ∈ T.biUnion id, v i).2 = (a : ℤ) * ∑ B ∈ T, (∑ i ∈ B, v i).2 / a := by
      rw [sum_biUnion hTd, Prod.snd_sum, mul_sum]
      exact sum_congr rfl fun B hB => (Int.mul_ediv_cancel' (hF B (hT hB)).2.2.2).symm
    rw [Prod.snd_sum] at hT2
    rw [e, Nat.cast_mul]
    exact mul_dvd_mul_left _ hT2

lemma good_all (n : ℕ) : 1 ≤ n → Good n := by
  induction n using induction_on_primes with
  | zero => intro h; omega
  | one => intro _; exact good_one
  | prime_mul p a hp ih =>
    intro h
    have ha : 1 ≤ a := by
      rcases Nat.eq_zero_or_pos a with h0 | h0
      · rw [h0, mul_zero] at h
        omega
      · exact h0
    exact good_mul p a hp.one_lt.le ha (good_prime p hp) (ih ha)

theorem problem8 (n : ℕ) (hn : 1 ≤ n)
    (f : Fin (4 * n - 3) → ZMod n × ZMod n) :
    ∃ s : Finset (Fin (4 * n - 3)),
      s.card = n ∧ ∑ i ∈ s, f i = 0 := by
  obtain ⟨t, _, htc, h1, h2⟩ := good_all n hn (Fin (4 * n - 3)) univ
    (fun i => (((f i).1.cast : ℤ), ((f i).2.cast : ℤ))) (by simp)
  refine ⟨t, htc, ?_⟩
  rw [Prod.fst_sum, ← ZMod.intCast_zmod_eq_zero_iff_dvd, Int.cast_sum] at h1
  rw [Prod.snd_sum, ← ZMod.intCast_zmod_eq_zero_iff_dvd, Int.cast_sum] at h2
  simp only [ZMod.intCast_zmod_cast] at h1 h2
  refine Prod.ext ?_ ?_
  · rw [Prod.fst_sum]
    exact h1
  · rw [Prod.snd_sum]
    exact h2
